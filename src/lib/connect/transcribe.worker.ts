import { env, pipeline } from "@huggingface/transformers";

env.allowLocalModels = false;

type Asr = (audio: Float32Array, options: Record<string, unknown>) => Promise<{ text: string } | { text: string }[]>;

let model: Promise<Asr> | null = null;

function load() {
  model ??= pipeline("automatic-speech-recognition", "onnx-community/whisper-base", {
    device: "wasm",
    dtype: "q8",
  }) as unknown as Promise<Asr>;
  model.catch(() => {
    model = null;
  });
  return model;
}

self.onmessage = async (event: MessageEvent<{ id: number; audio: Float32Array }>) => {
  const { id, audio } = event.data;
  try {
    const asr = await load();
    const result = await asr(audio, { task: "transcribe", chunk_length_s: 30, stride_length_s: 5 });
    const text = (Array.isArray(result) ? result.map((item) => item.text).join(" ") : result.text).trim();
    self.postMessage({ id, text });
  } catch (cause) {
    self.postMessage({ id, error: cause instanceof Error ? cause.message : "Transcription failed." });
  }
};
