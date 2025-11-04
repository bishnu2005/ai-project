import {useEffect, useRef, useState} from "react";
import { uploadAudio } from "../utils/api";

export default function Home() {
  const [recording, setRecording] = useState(false);
  const [status, setStatus] = useState("idle");
  const [result, setResult] = useState(null);
  const mediaRef = useRef(null);
  const chunksRef = useRef([]);

  async function startRec() {
    const stream = await navigator.mediaDevices.getUserMedia({audio:true});
    const mr = new MediaRecorder(stream);
    mediaRef.current = mr;
    chunksRef.current = [];
    mr.ondataavailable = e => { if (e.data.size > 0) chunksRef.current.push(e.data); };
    mr.onstop = async () => {
      const blob = new Blob(chunksRef.current, { type: "audio/webm" });
      const wav = await webmToWav(blob);
      setStatus("uploading");
      const res = await uploadAudio(wav);
      setResult(res);
      setStatus("done");
    };
    mr.start();
    setRecording(true);
  }
  function stopRec(){ mediaRef.current?.stop(); setRecording(false); }

  return (
    <div style={{fontFamily:"Inter, system-ui", maxWidth:900, margin:"40px auto", padding:"0 16px"}}>
      <h1>Emotion Voice AI</h1>
      <p>Record a short message and run the full pipeline.</p>
      <div style={{display:"flex", gap:12}}>
        {!recording ? <button onClick={startRec}>🎙️ Start</button> : <button onClick={stopRec}>⏹ Stop</button>}
        <button onClick={async ()=>{
          setStatus("uploading");
          const resp = await fetch("/sample.wav");
          const buf = await resp.arrayBuffer();
          const f = new File([buf], "sample.wav", {type:"audio/wav"});
          const res = await uploadAudio(f);
          setResult(res); setStatus("done");
        }}>Use sample</button>
      </div>
      <p>Status: {status}</p>

      {result && (
        <div style={{marginTop:20}}>
          <h3>Transcript</h3>
          <pre>{result?.stt?.text || ""}</pre>

          <h3>Emotion (Audio)</h3>
          <pre>{JSON.stringify(result?.audio_emotion, null, 2)}</pre>

          <h3>Text Sentiment</h3>
          <pre>{JSON.stringify(result?.text_sentiment, null, 2)}</pre>

          <h3>Fusion</h3>
          <pre>{JSON.stringify(result?.fusion, null, 2)}</pre>

          <h3>LLM Reply</h3>
          <pre>{JSON.stringify(result?.llm, null, 2)}</pre>
        </div>
      )}
    </div>
  );
}

/* convert webm → wav (mono 16k) in browser using WebAudio */
async function webmToWav(blob) {
  const ctx = new AudioContext({sampleRate:16000});
  const ab = await blob.arrayBuffer();
  const ad = await ctx.decodeAudioData(ab);
  const ch = ad.numberOfChannels > 1 ? mixToMono(ad) : ad.getChannelData(0);
  const wav = pcm16Wav(ch, ctx.sampleRate);
  return new File([wav], "recording.wav", {type:"audio/wav"});
}
function mixToMono(ad){
  const n = ad.length, out = new Float32Array(n);
  for (let c=0;c<ad.numberOfChannels;c++){
    const d = ad.getChannelData(c);
    for (let i=0;i<n;i++) out[i]+=d[i];
  }
  for (let i=0;i<n;i++) out[i]/=ad.numberOfChannels;
  return out;
}
function pcm16Wav(float32, sr){
  const buf = new ArrayBuffer(44 + float32.length*2);
  const view = new DataView(buf);
  // RIFF/WAVE header
  writeStr(view,0,'RIFF'); view.setUint32(4,36+float32.length*2,true);
  writeStr(view,8,'WAVE'); writeStr(view,12,'fmt '); view.setUint32(16,16,true);
  view.setUint16(20,1,true); view.setUint16(22,1,true); view.setUint32(24,sr,true);
  view.setUint32(28,sr*2,true); view.setUint16(32,2,true); view.setUint16(34,16,true);
  writeStr(view,36,'data'); view.setUint32(40,float32.length*2,true);
  let o=44; for(let i=0;i<float32.length;i++){ const s=Math.max(-1,Math.min(1,float32[i])); view.setInt16(o, s<0?s*0x8000:s*0x7FFF, true); o+=2; }
  return buf;
}
function writeStr(view, offset, str){ for(let i=0;i<str.length;i++) view.setUint8(offset+i, str.charCodeAt(i)); }
