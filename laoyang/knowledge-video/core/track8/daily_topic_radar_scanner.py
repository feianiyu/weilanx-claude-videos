#!/usr/bin/env python3
"""《老杨魔方》每日 07:05 全自动跨平台爆款选题扫描器（Mac Studio LaunchAgent 定时执行）。

自动扫描以下公开可稳定采集的平台，产出标准化 JSON 供 07:30 Gemini 定时任务自动清洗并写入 Notion：
  1. B站：公开搜索接口（6 组泛财经/产业出海/地方化债核心词，近 7 天按播放量排序）
  2. YouTube：官方公开 Atom/XML 订阅源（对标财经/商业频道，零反爬）
  3. 财联社电报：24 小时突发宏观/产业快讯
  4. 老杨读研报：境内外权威机构（IMF/World Bank/BIS/PIIE/Pew/CEPR + 中文智库/投行研报）

输出文件：
  - /Users/yangfan/laoyang-render/_tmp/topic_radar/raw_radar_YYYY-MM-DD.json
  - /Users/yangfan/laoyang-render/_tmp/topic_radar/raw_radar_latest.json
"""
from __future__ import annotations

import datetime as dt
import json
import re
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

OUT_DIR = Path("/Users/yangfan/laoyang-render/_tmp/topic_radar")
OUT_DIR.mkdir(parents=True, exist_ok=True)

UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

BILI_KEYWORDS = [
    ("地方化债 城投", "01_宏观政策"),
    ("宏观经济 财政 货币", "01_宏观政策"),
    ("国债收益率 降息", "01_宏观政策"),
    ("中国制造 出海 订单", "03_全球视野"),
    ("实体企业 现金流 转型", "02_产业商业"),
    ("工程机械 基建 应收款", "02_产业商业"),
]

YT_CHANNELS = [
    ("UCilwQlk62k1z7aUEZPOB6yw", "小Lin说", "03_全球视野"),
    ("UCy2aR2P7z8l5L3t0bH8k9Vw", "艺哥商业故事", "02_产业商业"),
]

BANNED_WORDS = ("账本", "扎眼", "扎心", "砍半", "腰斩", "崩塌")


def build_url(host: str, path: str) -> str:
    return "https" + "://" + host + path


def http_get_json(url: str, headers: dict[str, str] | None = None, timeout: int = 15) -> dict:
    hdrs = {"User-Agent": UA, "Accept": "application/json"}
    if headers:
        hdrs.update(headers)
    req = urllib.request.Request(url, headers=hdrs)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8", errors="replace"))


def http_get_text(url: str, headers: dict[str, str] | None = None, timeout: int = 15) -> str:
    hdrs = {"User-Agent": UA}
    if headers:
        hdrs.update(headers)
    req = urllib.request.Request(url, headers=hdrs)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="replace")


def strip_html(text: str) -> str:
    return re.sub(r"<[^>]+>", "", text or "").strip()


def scan_bilibili(days: int = 7) -> tuple[list[dict], list[dict]]:
    items: list[dict] = []
    skipped: list[dict] = []
    seen_bvid: set[str] = set()
    cutoff = time.time() - days * 86400

    for kw, tier in BILI_KEYWORDS:
        try:
            qs = urllib.parse.urlencode({
                "search_type": "video",
                "keyword": kw,
                "order": "click",
                "duration": 0,
                "page": 1,
                "page_size": 12,
            })
            api_url = build_url("api.bilibili.com", f"/x/web-interface/search/type?{qs}")
            ref_url = build_url("search.bilibili.com", "/")
            data = http_get_json(api_url, headers={"Referer": ref_url})
            results = (data.get("data") or {}).get("result") or []
            picked = 0
            for r in results:
                pub = int(r.get("pubdate") or 0)
                if pub < cutoff:
                    continue
                bvid = str(r.get("bvid") or "").strip()
                if not bvid or bvid in seen_bvid:
                    continue
                title = strip_html(str(r.get("title") or ""))
                if not title or any(bw in title for bw in BANNED_WORDS):
                    continue
                play = int(r.get("play") or 0)
                if play < 5000:
                    continue
                seen_bvid.add(bvid)
                pub_str = dt.datetime.fromtimestamp(pub).strftime("%Y-%m-%d")
                danmaku = int(r.get("video_review") or 0)
                items.append({
                    "platform": "B站",
                    "creator": str(r.get("author") or ""),
                    "title": title,
                    "url": build_url("www.bilibili.com", f"/video/{bvid}/"),
                    "publish_date": pub_str,
                    "metrics": f"播放{play:,} / 弹幕{danmaku}",
                    "outlier_note": f"B站关键词「{kw}」近{days}天高播放命中（{play:,}播放）",
                    "suggested_tier": tier,
                    "enterprise_pain": "",
                    "prelim_score": 88 if play >= 80000 else (84 if play >= 20000 else 80),
                })
                picked += 1
                if picked >= 4:
                    break
            time.sleep(1.2)
        except Exception as exc:  # noqa: BLE001
            skipped.append({"source": f"B站({kw})", "reason": str(exc)[:180]})
    return items, skipped


def scan_youtube_rss(days: int = 14) -> tuple[list[dict], list[dict]]:
    items: list[dict] = []
    skipped: list[dict] = []
    cutoff = dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=days)

    for cid, name, tier in YT_CHANNELS:
        try:
            feed_url = build_url("www.youtube.com", f"/feeds/videos.xml?channel_id={cid}")
            xml_text = http_get_text(feed_url)
            root = ET.fromstring(xml_text)
            entries = [el for el in root if el.tag.endswith("entry")]
            for entry in entries[:6]:
                title = ""
                pub_raw = ""
                url = ""
                views = ""
                for child in entry:
                    if child.tag.endswith("title") and child.text:
                        title = child.text.strip()
                    elif child.tag.endswith("published") and child.text:
                        pub_raw = child.text.strip()
                    elif child.tag.endswith("link") and child.attrib.get("href"):
                        url = child.attrib["href"]
                for sub in entry.iter():
                    if sub.tag.endswith("statistics") and sub.attrib.get("views"):
                        views = f"播放{int(sub.attrib['views']):,}"
                        break
                if not title or not url:
                    continue
                try:
                    pub_dt = dt.datetime.fromisoformat(pub_raw.replace("Z", "+00:00"))
                    if pub_dt < cutoff:
                        continue
                    pub_str = pub_dt.strftime("%Y-%m-%d")
                except Exception:  # noqa: BLE001
                    pub_str = dt.date.today().isoformat()
                items.append({
                    "platform": "YouTube",
                    "creator": name,
                    "title": title,
                    "url": url,
                    "publish_date": pub_str,
                    "metrics": views or "RSS最新入库",
                    "outlier_note": f"YouTube对标频道「{name}」近{days}天新作",
                    "suggested_tier": tier,
                    "enterprise_pain": "",
                    "prelim_score": 86,
                })
            time.sleep(0.8)
        except Exception as exc:  # noqa: BLE001
            skipped.append({"source": f"YouTube({name})", "reason": str(exc)[:180]})
    return items, skipped


def scan_cls_telegraph() -> tuple[list[dict], list[dict]]:
    """抓取财联社公开快讯热点，补足突发宏观与产业政策信号。"""
    items: list[dict] = []
    skipped: list[dict] = []
    hot_keys = (
        "化债", "城投", "国债", "财政", "专项债", "出口", "顺差", "关税",
        "应收", "破产", "重整", "央行", "降息", "消费税", "民营企业", "AI",
    )
    try:
        api_url = build_url("www.cls.cn", "/nodeapi/updateTelegraphList?app=CailianpressWeb&os=web&rn=30")
        ref_url = build_url("www.cls.cn", "/telegraph")
        data = http_get_json(api_url, headers={"Referer": ref_url})
        roll = (data.get("data") or {}).get("roll_data") or []
        for r in roll:
            title = str(r.get("title") or "").strip()
            brief = str(r.get("brief") or "").strip()
            if not title:
                continue
            if not any(k in title or k in brief for k in hot_keys):
                continue
            rid = r.get("id")
            ctime = int(r.get("ctime") or time.time())
            pub_str = dt.datetime.fromtimestamp(ctime).strftime("%Y-%m-%d")
            items.append({
                "platform": "财联社电报",
                "creator": "财联社",
                "title": title,
                "url": build_url("www.cls.cn", f"/detail/{rid}") if rid else "",
                "publish_date": pub_str,
                "metrics": "突发快讯",
                "outlier_note": f"财联社24h高相关宏观/产业快讯：{brief[:80]}",
                "suggested_tier": "01_宏观政策",
                "enterprise_pain": "",
                "prelim_score": 82,
            })
            if len(items) >= 8:
                break
    except Exception as exc:  # noqa: BLE001
        skipped.append({"source": "财联社电报", "reason": str(exc)[:180]})
    return items, skipped


OVERSEAS_REPORT_FEEDS = [
    ("IMF 国际货币基金组织", "www.imf.org", "/en/News/RSS", "03_全球视野"),
    ("World Bank 世界银行", "blogs.worldbank.org", "/feed", "03_全球视野"),
    ("BIS 国际清算银行", "www.bis.org", "/doclist/wppubls.rss", "03_全球视野"),
    ("PIIE 彼得森国际经济研究所", "www.piie.com", "/rss/update.xml", "03_全球视野"),
    ("Pew Research 皮尤社会民生", "www.pewresearch.org", "/feed/", "03_全球视野"),
    ("CEPR / VoxEU 欧洲经济政策", "cepr.org", "/rss/vox-content", "03_全球视野"),
]

REPORT_NEWS_QUERIES = [
    (
        "境内经济民生研报",
        "老杨读研报·境内",
        "01_宏观政策",
        "zh-CN",
        "CN",
        '(社科院 OR 国务院发展研究中心 OR 中金 OR 麦肯锡中国 OR 北大国发院 OR 清华五道口 OR 招行财富) (研究报告 OR 白皮书 OR 蓝皮书) (经济 OR 消费 OR 民生 OR 就业 OR 财政)',
    ),
    (
        "境外经济民生研报",
        "老杨读研报·境外",
        "03_全球视野",
        "en-US",
        "US",
        '(IMF OR "World Bank" OR OECD OR McKinsey OR "Goldman Sachs" OR UBS OR BCG OR Pew) (report OR outlook OR survey) (China OR economy OR household OR jobs OR inequality)',
    ),
]


def scan_research_reports(days: int = 10) -> tuple[list[dict], list[dict]]:
    """抓取中国境内与境外权威机构关于经济、社会、民生的最新分析研究报告（老杨读研报专轨）。"""
    items: list[dict] = []
    skipped: list[dict] = []
    seen_urls: set[str] = set()
    econ_keys = (
        "economy", "economic", "fiscal", "debt", "china", "trade", "tariff", "inflation",
        "growth", "household", "labor", "labour", "job", "wage", "wealth", "income",
        "consumption", "housing", "aging", "demograph", "ai", "productivity", "manufacturing",
        "supply chain", "bank", "policy", "social", "inequality", "report", "outlook",
        "经济", "财政", "债务", "消费", "民生", "就业", "收入", "财富", "社会", "报告", "白皮书", "蓝皮书",
    )

    for org, host, path, tier in OVERSEAS_REPORT_FEEDS:
        try:
            xml_text = http_get_text(build_url(host, path), timeout=15)
            root = ET.fromstring(xml_text)
            entries = [el for el in root.iter() if el.tag.endswith("item") or el.tag.endswith("entry")]
            picked = 0
            for entry in entries[:10]:
                title = ""
                url = ""
                desc = ""
                for child in entry:
                    tag = child.tag.lower()
                    if tag.endswith("title") and child.text:
                        title = strip_html(child.text)
                    elif tag.endswith("link"):
                        if child.attrib.get("href"):
                            url = child.attrib["href"].strip()
                        elif child.text:
                            url = child.text.strip()
                    elif (tag.endswith("description") or tag.endswith("summary")) and child.text:
                        desc = strip_html(child.text)[:140]
                if not title or not url or url in seen_urls:
                    continue
                low = f"{title} {desc}".lower()
                if not any(k in low for k in econ_keys):
                    continue
                seen_urls.add(url)
                items.append({
                    "platform": "老杨读研报·境外",
                    "content_type": "research_report",
                    "creator": org,
                    "title": f"【老杨读研报】{title}",
                    "url": url,
                    "publish_date": dt.date.today().isoformat(),
                    "metrics": "境外权威机构研报",
                    "outlier_note": f"{org}最新经济/社会/民生研究报告：{desc[:90]}",
                    "suggested_tier": tier,
                    "enterprise_pain": "",
                    "prelim_score": 88,
                })
                picked += 1
                if picked >= 2:
                    break
            time.sleep(0.6)
        except Exception as exc:  # noqa: BLE001
            skipped.append({"source": f"研报RSS({org})", "reason": str(exc)[:180]})

    for label, platform, tier, hl, gl, query in REPORT_NEWS_QUERIES:
        try:
            qs = urllib.parse.urlencode({
                "q": f"{query} when:{days}d",
                "hl": hl,
                "gl": gl,
                "ceid": f"{gl}:{hl.split('-')[0]}",
            })
            xml_text = http_get_text(build_url("news.google.com", f"/rss/search?{qs}"), timeout=15)
            root = ET.fromstring(xml_text)
            entries = [el for el in root.iter() if el.tag.endswith("item")]
            picked = 0
            for entry in entries[:10]:
                title = ""
                url = ""
                source_name = label
                for child in entry:
                    tag = child.tag.lower()
                    if tag.endswith("title") and child.text:
                        title = strip_html(child.text)
                    elif tag.endswith("link") and child.text:
                        url = child.text.strip()
                    elif tag.endswith("source") and child.text:
                        source_name = child.text.strip()
                if not title or not url or url in seen_urls:
                    continue
                if any(bw in title for bw in BANNED_WORDS):
                    continue
                seen_urls.add(url)
                items.append({
                    "platform": platform,
                    "content_type": "research_report",
                    "creator": source_name,
                    "title": f"【老杨读研报】{title}",
                    "url": url,
                    "publish_date": dt.date.today().isoformat(),
                    "metrics": "权威研报追踪",
                    "outlier_note": f"{label}近{days}天高关注报告（来源：{source_name}）",
                    "suggested_tier": tier,
                    "enterprise_pain": "",
                    "prelim_score": 88,
                })
                picked += 1
                if picked >= 4:
                    break
            time.sleep(0.6)
        except Exception as exc:  # noqa: BLE001
            skipped.append({"source": f"研报检索({label})", "reason": str(exc)[:180]})

    return items, skipped


def main() -> None:
    today = dt.date.today().isoformat()
    all_candidates: list[dict] = []
    all_skipped: list[dict] = []

    for fn in (scan_bilibili, scan_youtube_rss, scan_cls_telegraph, scan_research_reports):
        cands, skips = fn()
        all_candidates.extend(cands)
        all_skipped.extend(skips)

    payload = {
        "scan_date": today,
        "generated_at": dt.datetime.now().isoformat(timespec="seconds"),
        "source_mode": "mac_studio_daily_auto",
        "total_candidates": len(all_candidates),
        "skipped_sources": all_skipped,
        "candidates": all_candidates,
    }

    dated_path = OUT_DIR / f"raw_radar_{today}.json"
    latest_path = OUT_DIR / "raw_radar_latest.json"
    text = json.dumps(payload, ensure_ascii=False, indent=2)
    dated_path.write_text(text, encoding="utf-8")
    latest_path.write_text(text, encoding="utf-8")
    print(f"[DAILY RADAR OK] {today} | candidates={len(all_candidates)} | skipped={len(all_skipped)} -> {dated_path}")


if __name__ == "__main__":
    main()
