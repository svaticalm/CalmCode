"""Local CalmCode dictation. Output contains only the draft, never diagnostics."""
from pathlib import Path
import os
import sys
import wave

os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
import numpy as np
from faster_whisper import WhisperModel

def main(filename):
    folder = Path(__file__).resolve().parent / "whisper-base"
    check = filename == "--check"
    if not check:
        with wave.open(filename, "rb") as wav:
            rate = wav.getframerate()
            if wav.getnchannels() != 1 or wav.getsampwidth() != 2 or not 8000 <= rate <= 48000:
                raise ValueError("Expected mono PCM16")
            if wav.getnframes() > 125 * rate:
                raise ValueError("Recording too long")
            audio = np.frombuffer(wav.readframes(wav.getnframes()), dtype="<i2").astype(np.float32) / 32768
        if len(audio) < rate // 5 or np.max(np.abs(audio)) < .001:
            return
        if rate != 16000:
            from faster_whisper.audio import decode_audio
            audio = decode_audio(filename, sampling_rate=16000)

    model = WhisperModel(str(folder), device="cpu", compute_type="int8",
                         cpu_threads=min(os.cpu_count() or 2, 6), local_files_only=True)
    if not model.model.is_multilingual:
        raise RuntimeError("Multilingual Whisper model required")
    if check:
        print("Multilingual Whisper ready")
        return
    segments, info = model.transcribe(
        audio, task="transcribe", language=None, beam_size=3,
        vad_filter=True, vad_parameters={"min_silence_duration_ms": 600, "speech_pad_ms": 300},
        condition_on_previous_text=False, temperature=0.0,
    )
    text = "".join(s.text for s in segments).strip()
    if text:
        print(text)

if __name__ == "__main__":
    main(sys.argv[1])
