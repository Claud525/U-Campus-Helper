from fastapi import FastAPI, UploadFile, File, HTTPException
from faster_whisper import WhisperModel
import tempfile
import os

app = FastAPI(title="U Campus Helper Whisper Service")

print("正在加载 Whisper 模型，请稍候……")
# base.en 对英文听力较合适；CPU + INT8 可降低内存占用。
model = WhisperModel("base.en", device="cpu", compute_type="int8")
print("Whisper 模型加载成功！")

@app.get("/health")
def health():
    return {"status": "ok", "model": "base.en"}

@app.post("/transcribe")
async def transcribe(file: UploadFile = File(...)):
    temp_path = None
    try:
        suffix = os.path.splitext(file.filename or "audio.mp3")[1] or ".mp3"
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as temp:
            temp_path = temp.name
            temp.write(await file.read())

        print("收到音频，正在转写……")
        segments, info = model.transcribe(
            temp_path,
            language="en",
            beam_size=5,
            vad_filter=True
        )
        segments = list(segments)
        text = " ".join(segment.text.strip() for segment in segments).strip()
        print("转写完成！")

        return {
            "success": True,
            "language": info.language,
            "text": text,
            "segments": [
                {
                    "start": round(segment.start, 2),
                    "end": round(segment.end, 2),
                    "text": segment.text.strip()
                }
                for segment in segments
            ]
        }
    except Exception as exc:
        print("转写出错：", str(exc))
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        if temp_path and os.path.exists(temp_path):
            os.remove(temp_path)
