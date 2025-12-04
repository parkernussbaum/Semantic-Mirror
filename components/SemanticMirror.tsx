import React, { useEffect, useRef, useState, useCallback } from 'react';
import { analyzeFrame } from '../services/geminiService';
import { GenerativeState } from '../types';
import { Sparkles, Activity, Eye, Mic, Camera, RefreshCw } from 'lucide-react';

// Configuration
const GRID_SIZE = 14; // Size of the "pixels" (text characters)
const UPDATE_INTERVAL_MS = 6000; // How often Gemini analyzes the frame
const FONT_FAMILY = '"Space Mono", monospace';

const SemanticMirror: React.FC = () => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const offscreenCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const requestRef = useRef<number>(0);
  const analysisTimerRef = useRef<number>(0);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const dataArrayRef = useRef<Uint8Array | null>(null);

  const [isStreamReady, setIsStreamReady] = useState(false);
  const [generativeState, setGenerativeState] = useState<GenerativeState>({
    phrase: "INITIALIZING...",
    colors: ["#00FF88", "#FFFFFF", "#555555"],
    mood: "Waiting",
    timestamp: Date.now()
  });
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);

  // --- Setup Media Stream (Camera + Mic) ---
  useEffect(() => {
    const startMedia = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ 
          video: { width: 640, height: 480 }, // Low res is fine for this effect
          audio: true 
        });

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play();
          videoRef.current.onloadedmetadata = () => {
            setIsStreamReady(true);
          };
        }

        // Setup Audio Analysis
        const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
        audioContextRef.current = audioCtx;
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 64; // Small size for performance
        const source = audioCtx.createMediaStreamSource(stream);
        source.connect(analyser);
        
        analyserRef.current = analyser;
        dataArrayRef.current = new Uint8Array(analyser.frequencyBinCount);

      } catch (err) {
        console.error("Error accessing media devices:", err);
      }
    };

    startMedia();

    return () => {
      // Cleanup
      if (videoRef.current && videoRef.current.srcObject) {
        const stream = videoRef.current.srcObject as MediaStream;
        stream.getTracks().forEach(t => t.stop());
      }
      if (audioContextRef.current) {
        audioContextRef.current.close();
      }
    };
  }, []);

  // --- Gemini Analysis Loop ---
  const triggerAnalysis = useCallback(async () => {
    if (!videoRef.current || !offscreenCanvasRef.current || isAnalyzing) return;
    
    setIsAnalyzing(true);
    const video = videoRef.current;
    const offCtx = offscreenCanvasRef.current.getContext('2d', { willReadFrequently: true });
    
    if (!offCtx) return;

    // Draw current frame to offscreen canvas to get blob
    offscreenCanvasRef.current.width = video.videoWidth;
    offscreenCanvasRef.current.height = video.videoHeight;
    offCtx.drawImage(video, 0, 0);

    const base64 = offscreenCanvasRef.current.toDataURL('image/jpeg', 0.6).split(',')[1];
    
    try {
      const result = await analyzeFrame(base64);
      setGenerativeState({
        ...result,
        timestamp: Date.now()
      });
    } catch (e) {
      console.error(e);
    } finally {
      setIsAnalyzing(false);
    }
  }, [isAnalyzing]);

  useEffect(() => {
    if (isStreamReady) {
      // Initial trigger
      triggerAnalysis();
      // Loop
      analysisTimerRef.current = window.setInterval(triggerAnalysis, UPDATE_INTERVAL_MS);
    }
    return () => clearInterval(analysisTimerRef.current);
  }, [isStreamReady, triggerAnalysis]);


  // --- Main Animation Loop ---
  useEffect(() => {
    if (!isStreamReady || !canvasRef.current || !videoRef.current) return;

    // Create offscreen canvas once
    if (!offscreenCanvasRef.current) {
      offscreenCanvasRef.current = document.createElement('canvas');
    }

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d', { alpha: false });
    const offCtx = offscreenCanvasRef.current.getContext('2d', { willReadFrequently: true });

    if (!ctx || !offCtx) return;

    // Text characters to map brightness to (Standard ASCII map)
    const DENSITY = "Ñ@#W$9876543210?!abc;:+=-,._                    ";
    
    const render = () => {
      if (!videoRef.current) return;

      const width = canvas.width;
      const height = canvas.height;
      const video = videoRef.current;

      // 1. Audio Processing
      let currentVol = 0;
      if (analyserRef.current && dataArrayRef.current) {
        analyserRef.current.getByteFrequencyData(dataArrayRef.current);
        const avg = dataArrayRef.current.reduce((a, b) => a + b, 0) / dataArrayRef.current.length;
        currentVol = avg / 255; // Normalized 0-1
        setAudioLevel(currentVol);
      }

      // 2. Prepare Source Frame
      // We draw the video small to the offscreen canvas to "pixelate" it cheaply
      const cols = Math.floor(width / GRID_SIZE);
      const rows = Math.floor(height / GRID_SIZE);
      
      offscreenCanvasRef.current!.width = cols;
      offscreenCanvasRef.current!.height = rows;
      
      // Mirror effect
      offCtx.save();
      offCtx.scale(-1, 1);
      offCtx.drawImage(video, -cols, 0, cols, rows);
      offCtx.restore();

      const imageData = offCtx.getImageData(0, 0, cols, rows);
      const data = imageData.data;

      // 3. Render Loop
      ctx.fillStyle = '#050505'; // Clear background
      ctx.fillRect(0, 0, width, height);

      ctx.font = `${GRID_SIZE}px ${FONT_FAMILY}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';

      // Dynamic variables from Gemini
      const { phrase, colors } = generativeState;
      const phraseChars = phrase.replace(/\s/g, '').split(''); // Remove spaces for the matrix

      // Helper to pick color
      const getColor = (brightness: number, x: number, y: number) => {
        // Creative color mixing based on position and brightness
        if (brightness > 0.8) return colors[0]; // Highlight
        if (brightness > 0.4) return colors[1]; // Midtone
        return colors[2]; // Shadow
      };

      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const index = (y * cols + x) * 4;
          const r = data[index];
          const g = data[index + 1];
          const b = data[index + 2];
          
          // Simple brightness
          const brightness = (r + g + b) / 765; // 0-1

          if (brightness < 0.1) continue; // Skip very dark pixels

          const posX = x * GRID_SIZE + GRID_SIZE / 2;
          const posY = y * GRID_SIZE + GRID_SIZE / 2;

          // Reactivity: Jitter position based on volume
          const jitter = currentVol * 15; // Max 15px jitter
          const jX = (Math.random() - 0.5) * jitter;
          const jY = (Math.random() - 0.5) * jitter;

          // Character selection logic
          // Mode A: Density mapping (Standard ASCII)
          // Mode B: Semantic Mapping (Use the Gemini phrase)
          // Let's mix them. If loud, use density chars (chaos). If quiet, use phrase (clarity).
          
          let char = '';
          if (currentVol > 0.4) {
             // Chaos mode
             const charIndex = Math.floor((1 - brightness) * (DENSITY.length - 1));
             char = DENSITY[charIndex];
          } else {
             // Semantic mode
             // Cycle through the phrase based on spatial position to make it readable across the grid
             const phraseIndex = (x + y) % phraseChars.length;
             char = phraseChars[phraseIndex] || '*';
          }

          // Size modulation
          const scale = brightness * (1 + currentVol); 
          
          ctx.save();
          ctx.translate(posX + jX, posY + jY);
          ctx.scale(scale, scale);
          ctx.fillStyle = getColor(brightness, x, y);
          ctx.fillText(char, 0, 0);
          ctx.restore();
        }
      }

      requestRef.current = requestAnimationFrame(render);
    };

    render();

    return () => {
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    };
  }, [isStreamReady, generativeState]); // Re-bind if state changes (mostly for colors/phrase)

  // --- Resize Handler ---
  useEffect(() => {
    const handleResize = () => {
      if (canvasRef.current) {
        canvasRef.current.width = window.innerWidth;
        canvasRef.current.height = window.innerHeight;
      }
    };
    window.addEventListener('resize', handleResize);
    handleResize(); // Init
    return () => window.removeEventListener('resize', handleResize);
  }, []);


  return (
    <div className="relative w-full h-screen overflow-hidden bg-black">
      {/* Hidden Video Source */}
      <video ref={videoRef} className="hidden" muted playsInline />
      
      {/* Main Canvas */}
      <canvas ref={canvasRef} className="block absolute top-0 left-0 w-full h-full z-10" />

      {/* Loading State */}
      {!isStreamReady && (
        <div className="absolute inset-0 flex items-center justify-center text-white z-50">
           <div className="flex flex-col items-center gap-4 animate-pulse">
             <Camera className="w-12 h-12 text-gray-500" />
             <p className="font-mono text-sm tracking-widest text-gray-400">ACCESSING OPTICS...</p>
           </div>
        </div>
      )}

      {/* UI Overlay */}
      <div className="absolute top-0 left-0 w-full h-full pointer-events-none z-20 p-6 flex flex-col justify-between">
        
        {/* Header */}
        <div className="flex justify-between items-start">
          <div>
            <h1 className="text-white font-bold text-2xl font-mono tracking-tighter uppercase border-b-2 border-white inline-block pb-1 mb-2">
              Semantic Mirror
            </h1>
            <div className="flex items-center gap-2 text-xs font-mono text-gray-400">
              <span className={`w-2 h-2 rounded-full ${isStreamReady ? 'bg-green-500 animate-pulse' : 'bg-red-500'}`} />
              <span>LIVE FEED</span>
              <span className="text-gray-600">|</span>
              <div className="flex items-center gap-1">
                <Mic className="w-3 h-3" />
                <div className="w-16 h-1 bg-gray-800 rounded overflow-hidden">
                   <div 
                    className="h-full bg-green-400 transition-all duration-75 ease-out"
                    style={{ width: `${Math.min(audioLevel * 100, 100)}%` }}
                   />
                </div>
              </div>
            </div>
          </div>

          {/* AI Status Pill */}
          <div className="flex items-center gap-3">
             <div className={`
               flex items-center gap-2 px-3 py-1 rounded-full border border-gray-800 bg-black/50 backdrop-blur-sm
               transition-colors duration-500
             `} style={{ borderColor: isAnalyzing ? generativeState.colors[0] : '#333' }}>
               {isAnalyzing ? (
                 <RefreshCw className="w-3 h-3 text-white animate-spin" />
               ) : (
                 <Sparkles className="w-3 h-3" style={{ color: generativeState.colors[0] }} />
               )}
               <span className="text-xs font-mono text-gray-300 uppercase">
                 {isAnalyzing ? "Processing..." : "Gemini 2.5 Active"}
               </span>
             </div>
          </div>
        </div>

        {/* Footer Info Area */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-end">
          
          {/* Generated Data Display */}
          <div className="space-y-4">
             <div className="space-y-1">
               <span className="text-[10px] text-gray-500 uppercase tracking-widest font-mono">Detected Vibe</span>
               <div className="text-3xl md:text-5xl font-bold font-[Syne] uppercase leading-none tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-white to-gray-500 transition-all duration-1000 ease-in-out">
                 {generativeState.phrase}
               </div>
             </div>
             
             <div className="flex items-center gap-4">
               <div className="space-y-1">
                 <span className="text-[10px] text-gray-500 uppercase tracking-widest font-mono">Palette</span>
                 <div className="flex gap-2">
                   {generativeState.colors.map((c, i) => (
                     <div key={i} className="w-6 h-6 rounded-sm border border-white/20 shadow-[0_0_10px_rgba(0,0,0,0.5)] transition-all duration-1000" style={{ backgroundColor: c }} />
                   ))}
                 </div>
               </div>
               <div className="w-px h-8 bg-gray-800 mx-2" />
               <div className="space-y-1">
                 <span className="text-[10px] text-gray-500 uppercase tracking-widest font-mono">Mood</span>
                 <div className="text-sm font-mono text-gray-300 uppercase">{generativeState.mood}</div>
               </div>
             </div>
          </div>

          {/* Controls / Hints */}
          <div className="text-right hidden md:block">
            <div className="inline-flex flex-col items-end gap-1 text-xs text-gray-500 font-mono">
              <div className="flex items-center gap-2">
                <span className="text-white">MAKE NOISE</span>
                <Activity className="w-3 h-3" />
                <span>TO DISRUPT</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-white">MOVE SLOW</span>
                <Eye className="w-3 h-3" />
                <span>TO CLARIFY</span>
              </div>
            </div>
          </div>

        </div>
      </div>
      
      {/* Decorative corners */}
      <div className="absolute top-6 left-6 w-4 h-4 border-l-2 border-t-2 border-white/30 pointer-events-none z-20" />
      <div className="absolute top-6 right-6 w-4 h-4 border-r-2 border-t-2 border-white/30 pointer-events-none z-20" />
      <div className="absolute bottom-6 left-6 w-4 h-4 border-l-2 border-b-2 border-white/30 pointer-events-none z-20" />
      <div className="absolute bottom-6 right-6 w-4 h-4 border-r-2 border-b-2 border-white/30 pointer-events-none z-20" />

    </div>
  );
};

export default SemanticMirror;