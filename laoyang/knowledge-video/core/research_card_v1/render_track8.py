#!/usr/bin/env python3
"""
Track 8 (research_card_v1) Production Pipeline Entrypoint
HARD RULE: Exclusively uses 《老杨魔方》 Volcengine cloned voice from /Users/yangfan/laoyang-render/tts.env.
Never falls back to generic system/cloud TTS voices.
"""
import argparse
import json
import os
import sys

DEFAULT_TTS_ENV = "/Users/yangfan/laoyang-render/tts.env"


def load_laoyang_voice_env(env_path: str = DEFAULT_TTS_ENV) -> dict:
    if not os.path.exists(env_path):
        raise RuntimeError(
            f"[BLOCKED] Missing {env_path}. Track 8 MUST use 老杨魔方 Volcengine cloned voice; "
            "generic voice fallback is strictly forbidden."
        )
    env = {}
    with open(env_path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            env[k.strip()] = v.strip().strip('"').strip("'")
    # Verify required Volcengine voice keys exist
    has_voice = bool(env.get("VOLC_SPEAKER_ID")) and bool(env.get("VOLC_APP_ID") or env.get("VOLC_API_KEY"))
    if not has_voice:
        raise RuntimeError(
            f"[BLOCKED] No 老杨魔方 cloned voice ID found in {env_path}. "
            "Refusing to run with a non-brand voice."
        )
    return env


def main():
    parser = argparse.ArgumentParser(description="Track 8 (research_card_v1) Pipeline")
    parser.add_argument("--spec", required=True, help="Path to episode spec JSON")
    parser.add_argument("--tts-env", default=DEFAULT_TTS_ENV, help="Path to Volcengine tts.env")
    parser.add_argument("--dry-run", action="store_true", help="Validate spec & 老杨魔方 voice config without rendering")
    args = parser.parse_args()

    voice_cfg = load_laoyang_voice_env(args.tts_env)
    with open(args.spec, "r", encoding="utf-8") as f:
        spec = json.load(f)

    assert spec.get("layout") == "research_card_v1", "Spec layout must be research_card_v1"
    assert spec.get("voice_policy", {}).get("allow_generic_fallback") is False, "Generic fallback must be False"

    print(f"[OK] Verified Track 8 spec ({spec.get('ep')}) + 老杨魔方 Volcengine voice env ({args.tts_env}).")
    if args.dry_run:
        print("[DRY-RUN] Validation passed. No render executed.")
        return

    print("[INFO] Ready to invoke repo core Volcengine TTS synth -> 30fps RMS envelope -> Chromium/FFmpeg render.")
    print("[INFO] Wire your existing repo core/tts_volc.py synthesize() call here to generate per-page WAVs.")


if __name__ == "__main__":
    main()
