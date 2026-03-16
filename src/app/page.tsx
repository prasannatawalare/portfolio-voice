"use client";

import React, { useState, useRef, useEffect } from 'react';
import { Mic, Square, Loader2, User, Bot, PhoneOff } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

type Message = {
  id: string;
  sender: 'user' | 'ai';
  text: string;
};

export default function Home() {
  const [isRecording, setIsRecording] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  
  // Audio context refs for silence detection
  const audioContextRef = useRef<AudioContext | null>(null);
  const streamSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const silenceTimerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Cleanup audio context on unmount
  useEffect(() => {
    return () => {
      if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
        audioContextRef.current.close();
      }
      if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
    };
  }, []);

  const startConversation = async () => {
    setHasStarted(true);
    setIsProcessing(true);
    
    try {
      // Create empty file to trigger an initial greeting from the API
      const emptyBlob = new Blob([], { type: 'audio/webm' });
      const formData = new FormData();
      formData.append('file', emptyBlob, 'greeting.webm');
      formData.append('isGreeting', 'true');

      const response = await fetch('/api/chat', {
        method: 'POST',
        body: formData,
      });

      if (response.ok) {
        const data = await response.json();
        if (data.aiText) {
          setMessages([{ id: Date.now().toString(), sender: 'ai', text: data.aiText }]);
        }
        if (data.audioBase64) {
          playAudioFromBase64(data.audioBase64);
        }
      }
    } catch (e) {
      console.error(e);
      setMessages([{ id: '1', sender: 'ai', text: "Hi, I'm Prasanna's AI assistant." }]);
    } finally {
      setIsProcessing(false);
    }
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      // Set up AudioContext for silence detection
      const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
      audioContextRef.current = audioContext;
      const analyser = audioContext.createAnalyser();
      analyser.minDecibels = -50; // Ignore quiet background noise
      analyser.maxDecibels = -10;
      analyser.smoothingTimeConstant = 0.85;
      
      const source = audioContext.createMediaStreamSource(stream);
      source.connect(analyser);
      streamSourceRef.current = source;
      analyserRef.current = analyser;

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        await processAudio(audioBlob);
      };

      mediaRecorder.start();
      setIsRecording(true);
      
      // Stop any playing audio
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      }
      
      detectSilence(); // Start polling for silence
    } catch (err) {
      console.error("Error accessing microphone:", err);
      // alert("Could not access microphone. Please check permissions.");
    }
  };

  const detectSilence = () => {
    if (!analyserRef.current || !isRecording) return;

    const analyser = analyserRef.current;
    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);
    
    // Give the user 2 seconds to START speaking before we aggressively trigger silence
    const startTime = Date.now();
    
    const checkAudioLevel = () => {
      if (!isRecording || !mediaRecorderRef.current || mediaRecorderRef.current.state !== 'recording') return;
      
      analyser.getByteFrequencyData(dataArray);
      let sum = 0;
      for (let i = 0; i < bufferLength; i++) {
        sum += dataArray[i];
      }
      
      const average = sum / bufferLength;

      // Only start calculating silence timeout 1.5 seconds after recording starts
      if (Date.now() - startTime > 1500) {
        // If volume drops below threshold, start the timer
        if (average < 5) { 
          if (!silenceTimerRef.current) {
            // Trigger stop recording after 1.5 seconds of silence
            silenceTimerRef.current = setTimeout(() => {
              console.log("Silence detected, stopping recording...");
              stopRecording();
            }, 1500); 
          }
        } else {
          // User is speaking, clear the silence timer
          if (silenceTimerRef.current) {
            clearTimeout(silenceTimerRef.current);
            silenceTimerRef.current = null;
          }
        }
      }
      
      requestAnimationFrame(checkAudioLevel);
    };
    
    checkAudioLevel();
  };

  const stopRecording = () => {
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    
    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      audioContextRef.current.close();
      audioContextRef.current = null;
    }

    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      
      // Stop all tracks to release mic
      mediaRecorderRef.current.stream.getTracks().forEach(track => track.stop());
    }
  };

  const stopConversation = () => {
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current.stream.getTracks().forEach(track => track.stop());
    }
    setIsRecording(false);
    
    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      audioContextRef.current.close();
      audioContextRef.current = null;
    }

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current.onended = null;
    }
    
    setHasStarted(false);
    setIsProcessing(false);
  };

  const processAudio = async (audioBlob: Blob) => {
    setIsProcessing(true);
    
    // Add a temporary processing message
    const tempId = Date.now().toString();
    
    try {
      const formData = new FormData();
      formData.append('file', audioBlob, 'recording.webm');

      const response = await fetch('/api/chat', {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        throw new Error('Failed to process message');
      }

      const data = await response.json();
      
      // Add user message
      setMessages(prev => [...prev, { id: tempId, sender: 'user', text: data.userText }]);
      
      // Add AI message
      if (data.aiText) {
        setMessages(prev => [...prev, { id: tempId + '-ai', sender: 'ai', text: data.aiText }]);
      }

      // Play audio response
      if (data.audioBase64) {
        playAudioFromBase64(data.audioBase64);
      }

    } catch (error) {
      console.error("Chat error:", error);
      alert("Sorry, there was an error processing your request.");
    } finally {
      setIsProcessing(false);
    }
  };

  const playAudioFromBase64 = (base64String: string) => {
    try {
      const binaryString = window.atob(base64String);
      const len = binaryString.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: 'audio/wav' }); // Assuming WAV from Sarvam
      const url = URL.createObjectURL(blob);
      
      if (!audioRef.current) {
        audioRef.current = new Audio();
      }
      
      audioRef.current.src = url;
      audioRef.current.play();

      audioRef.current.onended = () => {
        // Once AI finishes speaking, wait a tiny bit then start recording
        setTimeout(() => {
           startRecording();
        }, 500);
      };

    } catch (e) {
      console.error("Audio playback failed", e);
      // Give it a tiny delay on error to not insta-record
      setTimeout(() => startRecording(), 1000);
    }
  };

  return (
    <div className="flex flex-col md:flex-row h-[100dvh] w-full bg-[#FAFAFA] text-zinc-800 font-sans overflow-hidden">
      
      {/* Sidebar - Transcription */}
      <aside className="w-full md:w-96 bg-white border-b md:border-b-0 md:border-r border-zinc-100 shadow-[0_2px_8px_rgba(0,0,0,0.02)] md:shadow-[2px_0_8px_rgba(0,0,0,0.02)] flex flex-col h-[50dvh] md:h-full z-10">
        <div className="p-4 md:p-6 border-b border-zinc-100 shrink-0">
          <h2 className="text-xl font-medium tracking-tight">Conversation</h2>
          <p className="text-sm text-zinc-500 mt-1">Live transcription history</p>
        </div>
        
        <div className="flex-1 overflow-y-auto p-4 space-y-6">
          <AnimatePresence initial={false}>
            {messages.map((msg) => (
              <motion.div 
                key={msg.id}
                initial={{ opacity: 0, y: 10, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                className={`flex w-full ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div className={`flex gap-3 max-w-[85%] ${msg.sender === 'user' ? 'flex-row-reverse' : 'flex-row'}`}>
                  <div className={`flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center ${
                    msg.sender === 'user' ? 'bg-zinc-100 text-zinc-600' : 'bg-black text-white'
                  }`}>
                    {msg.sender === 'user' ? <User size={16} /> : <Bot size={16} />}
                  </div>
                  <div className={`py-2.5 px-3.5 rounded-2xl text-[15px] leading-relaxed ${
                    msg.sender === 'user' 
                      ? 'bg-zinc-100 text-zinc-800 rounded-tr-sm' 
                      : 'bg-white border border-zinc-200 text-zinc-700 rounded-tl-sm shadow-sm'
                  }`}>
                    {msg.text}
                  </div>
                </div>
              </motion.div>
            ))}
            
            {isProcessing && (
              <motion.div 
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex w-full justify-start"
              >
                <div className="flex gap-3 max-w-[85%]">
                  <div className="flex-shrink-0 w-8 h-8 rounded-full bg-black text-white flex items-center justify-center">
                    <Bot size={16} />
                  </div>
                  <div className="py-2.5 px-4 rounded-2xl bg-white border border-zinc-200 rounded-tl-sm shadow-sm flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 bg-zinc-400 rounded-full animate-bounce [animation-delay:-0.3s]"></span>
                    <span className="w-1.5 h-1.5 bg-zinc-400 rounded-full animate-bounce [animation-delay:-0.15s]"></span>
                    <span className="w-1.5 h-1.5 bg-zinc-400 rounded-full animate-bounce"></span>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          <div ref={messagesEndRef} />
        </div>
      </aside>

      {/* Main Area */}
      <main className="flex-1 flex flex-col items-center justify-center relative px-4 py-8 md:py-0 h-[50dvh] md:h-full">
        
        {/* Abstract Background pattern */}
        <div className="absolute inset-0 pointer-events-none opacity-[0.03] bg-[radial-gradient(#000_1px,transparent_1px)] [background-size:24px_24px]"></div>
        
        <div className="max-w-md w-full flex flex-col items-center text-center z-10">
          <h1 className="text-3xl md:text-4xl font-semibold tracking-tight mb-3 text-zinc-900">
            Prasanna's AI
          </h1>
          <p className="text-zinc-500 mb-8 md:mb-12 max-w-sm text-balance text-sm md:text-base">
            Tap the microphone and ask a question about my experience, skills, or projects.
          </p>

          {/* Recording UI */}
          <div className="relative flex items-center justify-center mb-8">
            {!hasStarted ? (
              <button
                onClick={startConversation}
                disabled={isProcessing}
                className="px-8 py-4 bg-black text-white rounded-full font-medium hover:scale-105 transition-all shadow-xl shadow-black/10 disabled:opacity-50"
              >
                {isProcessing ? <Loader2 className="w-5 h-5 animate-spin mx-auto" /> : "Start Conversation"}
              </button>
            ) : (
              <>
                {/* Pulsing rings when recording */}
                {isRecording && (
                  <>
                    <motion.div 
                      initial={{ opacity: 0.5, scale: 1 }}
                      animate={{ opacity: 0, scale: 2 }}
                      transition={{ duration: 1.5, repeat: Infinity, ease: "easeOut" }}
                      className="absolute w-32 h-32 bg-black rounded-full opacity-20"
                    />
                    <motion.div 
                      initial={{ opacity: 0.5, scale: 1 }}
                      animate={{ opacity: 0, scale: 1.5 }}
                      transition={{ duration: 1.5, repeat: Infinity, ease: "easeOut", delay: 0.5 }}
                      className="absolute w-32 h-32 bg-black rounded-full opacity-20"
                    />
                  </>
                )}
                
                <button
                  onClick={isRecording ? stopRecording : startRecording}
                  disabled={isProcessing}
                  className={`relative z-10 flex items-center justify-center w-24 h-24 rounded-full shadow-xl transition-all duration-300 ${
                    isRecording 
                      ? 'bg-red-500 text-white hover:bg-red-600 shadow-red-500/30' 
                      : isProcessing
                        ? 'bg-zinc-200 text-zinc-400 cursor-not-allowed'
                        : 'bg-zinc-900 text-white hover:bg-black shadow-zinc-900/20'
                  }`}
                >
                  {isProcessing ? (
                    <Loader2 className="w-8 h-8 animate-spin" />
                  ) : isRecording ? (
                    <Square className="w-8 h-8 fill-current" />
                  ) : (
                    <Mic className="w-10 h-10" />
                  )}
                </button>
              </>
            )}
          </div>

          {hasStarted && (
            <button
              onClick={stopConversation}
              className="mb-8 flex items-center gap-2 px-4 py-2 rounded-full text-zinc-500 hover:text-red-500 hover:bg-red-50 transition-colors text-sm font-medium"
            >
              <PhoneOff className="w-4 h-4" />
              End Conversation
            </button>
          )}

          <div className="h-6">
            <AnimatePresence mode="wait">
              {isRecording && (
                <motion.p 
                  key="recording"
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -5 }}
                  className="text-red-500 font-medium animate-pulse"
                >
                  Listening...
                </motion.p>
              )}
              {isProcessing && (
                <motion.p 
                  key="processing"
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -5 }}
                  className="text-zinc-500 font-medium"
                >
                  Synthesizing response...
                </motion.p>
              )}
            </AnimatePresence>
          </div>

        </div>
      </main>
    </div>
  );
}
