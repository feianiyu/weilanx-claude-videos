"""Fail-closed tests for the knowledge-video track router."""
import importlib.util
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "produce_ep.py"
SPEC = importlib.util.spec_from_file_location("produce_ep", SCRIPT)
produce_ep = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(produce_ep)


class TrackRoutingTests(unittest.TestCase):
    def test_existing_tracks_resolve(self):
        cases = {
            "1号": "anim_v2",
            "咨询轨": "anim_v2",
            "2号": "dossier_v1",
            "档案轨": "dossier_v1",
            "3号": "collage_v1",
            "拼贴轨": "collage_v1",
        }
        for alias, expected in cases.items():
            with self.subTest(alias=alias):
                self.assertEqual(produce_ep.resolve_track_layout({"track": alias}), expected)

    def test_declared_but_unwired_tracks_are_not_mapped_to_anim(self):
        cases = {
            "4号": "cinemag_v1",
            "5号": "truestory_v1",
            "6号": "cine3d_v2",
            "7号": "metaphor_v1",
        }
        for alias, expected in cases.items():
            with self.subTest(alias=alias):
                resolved = produce_ep.resolve_track_layout({"track": alias})
                self.assertEqual(resolved, expected)
                self.assertNotEqual(resolved, "anim_v2")
                self.assertNotIn(resolved, produce_ep.SUPPORTED_COMPILE_TRACKS)

    def test_unknown_explicit_track_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "未知 track"):
            produce_ep.resolve_track_layout({"track": "8号轨"})

    def test_legacy_layout_version_defaults_to_anim(self):
        self.assertEqual(produce_ep.resolve_track_layout({"layout": "v10"}), "anim_v2")

    def test_compile_refuses_unwired_track(self):
        with self.assertRaisesRegex(RuntimeError, "拒绝静默降级"):
            produce_ep.compile_episode({"track": "7号"})

    def test_preflight_reports_unwired_track(self):
        brief = {
            "slug": "routing-test",
            "ep": "TEST",
            "series_title": "测试",
            "series_sub": "测试副标题",
            "column": "测试",
            "cover": {"topic": "测试", "title": "测试"},
            "publish": {"title": "测试", "desc": "测试", "tags": []},
            "shots": [{"sub": "测试句子", "kind": "text"}] * 6,
            "track": "7号",
        }
        errors = produce_ep.validate_brief(brief)
        self.assertTrue(any("尚未接入" in item for item in errors), errors)


if __name__ == "__main__":
    unittest.main()
