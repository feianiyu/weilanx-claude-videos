# AgentMuse 云端 Linux 渲染接入指南（老杨魔方三轨统一工厂）

本指南用于让你的个人 **AgentMuse** 在云端 Linux 容器/沙箱中，直接拉取本仓库并完成 **Observatory（极地光学观测轨）**、**Dossier（档案纪实轨）** 和 **Editorial（浅烟雾灰咨询轨）** 的全自动 1080×1920 竖屏渲染。

---

## 一、环境初始化（首次运行一次即可）

```bash
git clone https://github.com/feianiyu/weilanx-claude-videos.git
cd weilanx-claude-videos
bash laoyang/mac-render/setup_linux.sh
```

看到 `AGENTMUSE_ENV_READY` 即表示 Chromium、FFmpeg、NumPy 与中文字体全部就绪。

---

## 二、配置密钥（二选一，绝不提交进 Git）

在 AgentMuse 的环境变量（Secrets）中配置，或在仓库根目录创建 `.env`：

```bash
VOLC_API_KEY="你的火山引擎语音合成 API Key"
VOLC_SPEAKER_ID="老杨本人复刻音色 Speaker ID"
# 可选：Editorial 轨实时补图才需要；Observatory 纯代码轨不需要
PIXABAY_API_KEY="可选"
```

---

## 三、一键出片命令

AgentMuse 只需写出一份 ~60 行极简 `brief.json`，然后执行：

```bash
python3 laoyang/mac-render/produce_ep.py brief.json --no-upload
```

- **可选参数**：
  - `--compile-only`：只做 7 条硬红线预检与编译，不配音、不渲染（调试秒级返回）
  - `--outbox ./outbox`：指定输出目录（默认 `<repo>/outbox/<slug>/`）
  - `--jobs 4`：指定并行渲染进程数（Linux 默认按 CPU 核数在 `2–8` 间自适应）
- **交付产物**（位于 `outbox/<slug>/`）：
  - `老杨魔方_<标题>.mp4`（1080×1920 / 30fps / `-14 LUFS` 母带，>26MB 自动压至 ~23MB）
  - `封面.png`（保留老杨魔方原版 `#F59B23` 橘黄大字、`#3EF09A` 翡翠绿魔方 Logo 与「老杨读研报」药丸）
  - `发布文案.md`（标题 + 钩子摘要 + 标签）

---

## 四、Observatory 极地光学轨 `brief.json` 最小模板

```json
{
  "track": "observatory",
  "slug": "2026-12-08_示例选题_obs",
  "ep": "EP.63",
  "series_title": "高盛测算倒查税5000亿",
  "series_sub": "补得上2.8万亿广义财政缺口吗",
  "column": "老杨读研报",
  "cover": {
    "topic": "倒查税",
    "title": "高盛测算倒查税<br>多收5000亿<br>难补2.8万亿坑",
    "en": "GOLDMAN SACHS · CHINA FISCAL GAP MODEL",
    "sub": "税收3000亿+社保2000亿 · 覆盖不足18% · 信心冲击超地产",
    "tag2": "老杨读研报"
  },
  "publish": {
    "title": "高盛测算：倒查税5000亿补得上坑吗",
    "desc": "首句即钩子，简述核心冲突与3个看点，结尾带A/B/C评论区互动问题。",
    "tags": ["#民营企业", "#财税改革", "#宏观经济", "#高盛研报"]
  },
  "shots": [
    {
      "sec": "多收五千亿",
      "emo": "hook",
      "kind": "obs_stream",
      "sub": "倒查税多收五千亿，真能补上两万八千亿的财政大坑吗？",
      "hi": ["五千亿", "两万八千亿"],
      "kicker": "GOLDMAN SACHS · FISCAL TELEMETRY",
      "title": "严征管能补上财政大坑吗",
      "badge": "高盛团队测算",
      "big_num": "5000亿",
      "big_label": "税务与社保严征管一年额外增收",
      "sub_note": "对比 2.8 万亿广义财政缺口"
    },
    {
      "sec": "老板怎么看",
      "emo": "ask",
      "kind": "obs_close",
      "sub": "这轮税费合规收紧，你所在的行业体感如何？评论区选个选项聊聊。",
      "hi": ["体感如何"],
      "kicker": "04 / OBSERVATION & OPEN QUESTION",
      "title": "把判断留给一线经营者",
      "takeaways": [
        "严征管增收 5000 亿，难填 2.8 万亿广义财政大坑",
        "对企业现金流与信心的边际拖累，值得高度警惕",
        "长期破局靠稳预期、清欠款与央地财税机制重塑"
      ],
      "question": "这轮税费与社保合规收紧，你所在行业体感如何？",
      "options": [
        "A. 现金流与用工成本明显承压",
        "B. 正在补齐合规，扩张更谨慎",
        "C. 原本规范，目前影响不大"
      ]
    }
  ]
}
```

**8 大原生光学原语（相邻两镜 `kind` 不重复，镜 01 必为 `obs_stream`，终镜必为 `obs_close`）**：
`obs_stream`｜`obs_wireframe`｜`obs_curve`｜`obs_cascade`｜`obs_array`｜`obs_split`｜`obs_ledger`｜`obs_close`

**4 条硬红线（违反会被预检拦截）**：
1. `shots[0].sub` ≤ 30 字；
2. `publish.title` ≤ 16 字；
3. `cover.topic` 必须是 `cover.title` 的精确子串，且 `cover.title` ≤ 3 行、每行 ≤ 8 字；
4. 相邻两镜 `kind` 不可重复，绝不自动发布。

---

## 五、可直接复制给 AgentMuse 的系统指令（Prompt）

```text
你是老杨魔方视频工厂的云端渲染执行代理。仓库地址：https://github.com/feianiyu/weilanx-claude-videos.git 。
首次执行时先运行 `bash laoyang/mac-render/setup_linux.sh` 完成环境初始化并确认输出 `AGENTMUSE_ENV_READY`。
每次接到选题后，按 `laoyang/mac-render/AGENTMUSE_GUIDE.md` 规范编写 ~60 行极简 `brief.json`（默认使用 `"track": "observatory"`，涵盖 8 大光学原语、4 章胶囊结构与 A/B/C 互动收口），
执行 `python3 laoyang/mac-render/produce_ep.py brief.json --no-upload` 一键完成配音、语速对齐、防冻结质检、1080×1920 渲染与封面生成，
最后把 `outbox/<slug>/` 下的 MP4 成片、封面.png 和 发布文案.md 返回给我审阅，严禁自动发布。
```
