import React, { useState, useRef, useEffect } from 'react';
import { Send, Bot, User, Sparkles, Loader2, Trash2, Image as ImageIcon, MessageSquare, Volume2, Square, Mic, Phone, PhoneOff } from 'lucide-react';

// Use the API key provided by the environment
const apiKey = process.env.GEMINI_API_KEY || ""; 

// Utility to handle API calls with exponential backoff
async function generateGeminiResponse(chatHistory, systemPrompt = "You are a helpful AI assistant. You fluently speak Armenian (հայերեն) and English. Always respond in the language the user speaks to you. CRITICAL INSTRUCTION: Keep your responses concise (1-2 sentences maximum). Speak clearly as if you are in a real-time voice call.") {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent?key=${apiKey}`;

    const contents = chatHistory.map(msg => ({
        role: msg.role === 'bot' ? 'model' : 'user',
        parts: [{ text: msg.text }]
    }));

    const payload = {
        contents,
        systemInstruction: { parts: [{ text: systemPrompt }] },
        generationConfig: { maxOutputTokens: 400 } 
    };

    let delay = 1000;
    let lastError = null;

    for (let attempt = 1; attempt <= 5; attempt++) {
        try {
            const response = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            if (!response.ok) throw new Error(`API Error: ${response.status}`);

            const data = await response.json();
            const text = data.candidates?.[0]?.content?.parts?.[0]?.text;

            if (!text) throw new Error("Invalid response format from API");

            return text;
        } catch (error) {
            lastError = error;
            if (attempt < 5) {
                await new Promise(resolve => setTimeout(resolve, delay));
                delay *= 2;
            }
        }
    }
    throw lastError || new Error("Failed to generate response after multiple attempts.");
}

// Utility to handle Image API calls
async function generateImageResponse(promptText: string) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent?key=${apiKey}`;
    const payload = {
        contents: [
            {
                parts: [
                    {
                        text: promptText
                    }
                ]
            }
        ],
        generationConfig: {
            responseModalities: ["IMAGE"]
        }
    };

    let delay = 1000;
    let lastError = null;

    for (let attempt = 1; attempt <= 5; attempt++) {
        try {
            const response = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                throw new Error(`API Error: ${response.status} ${JSON.stringify(errorData)}`);
            }

            const data = await response.json();
            
            // Nano banana models (gemini-2.5-flash-image) return image parts in candidates
            const parts = data.candidates?.[0]?.content?.parts || [];
            const imagePart = parts.find((p: any) => p.inlineData);
            const base64 = imagePart?.inlineData?.data;

            if (!base64) throw new Error("Invalid image response format from API or content filtered.");

            return `data:image/png;base64,${base64}`;
        } catch (error) {
            lastError = error;
            if (attempt < 5) {
                await new Promise(resolve => setTimeout(resolve, delay));
                delay *= 2;
            }
        }
    }
    throw lastError || new Error("Failed to generate image after multiple attempts.");
}

// Utility to handle TTS API calls and convert PCM to WAV
async function generateSpeechResponse(text, voiceName = "Aoede") {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-tts-preview:generateContent?key=${apiKey}`;
    const payload = {
        contents: [{ parts: [{ text }] }],
        generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } }
        }
    };

    let delay = 1000;
    let lastError = null;

    for (let attempt = 1; attempt <= 3; attempt++) {
        try {
            const response = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            if (!response.ok) throw new Error(`TTS API Error: ${response.status}`);
            
            const data = await response.json();
            const inlineData = data.candidates?.[0]?.content?.parts?.[0]?.inlineData;
            
            if (!inlineData) throw new Error("No audio data received. The language or characters might not be fully supported by the voice model.");

            const { mimeType, data: base64 } = inlineData;
            const match = mimeType.match(/rate=(\d+)/);
            const sampleRate = match ? parseInt(match[1], 10) : 24000;

            const binaryString = atob(base64);
            const pcmData = new Uint8Array(binaryString.length);
            for (let i = 0; i < binaryString.length; i++) {
                pcmData[i] = binaryString.charCodeAt(i);
            }

            const buffer = new ArrayBuffer(44 + pcmData.length);
            const view = new DataView(buffer);
            const writeString = (view: DataView, offset: number, string: string) => {
                for (let i = 0; i < string.length; i++) view.setUint8(offset + i, string.charCodeAt(i));
            };

            writeString(view, 0, 'RIFF');
            view.setUint32(4, 36 + pcmData.length, true);
            writeString(view, 8, 'WAVE');
            writeString(view, 12, 'fmt ');
            view.setUint32(16, 16, true);
            view.setUint16(20, 1, true); 
            view.setUint16(22, 1, true); 
            view.setUint32(24, sampleRate, true);
            view.setUint32(28, sampleRate * 2, true); 
            view.setUint16(32, 2, true); 
            view.setUint16(34, 16, true); 
            writeString(view, 36, 'data');
            view.setUint32(40, pcmData.length, true);

            const pcmView = new Uint8Array(buffer, 44);
            pcmView.set(pcmData);

            const blob = new Blob([view], { type: 'audio/wav' });
            return URL.createObjectURL(blob);
        } catch (error) {
            lastError = error;
            if (attempt < 3) {
                await new Promise(resolve => setTimeout(resolve, delay));
                delay *= 2;
            }
        }
    }
    throw lastError || new Error("Failed to generate speech");
}

export default function App() {
    const [messages, setMessages] = useState<any[]>([
        { id: '1', role: 'bot', text: "Hello! I'm your AI Assistant. How can I help you today?\nԲարև Ձեզ, ինչպե՞ս կարող եմ օգնել Ձեզ այսօր:" }
    ]);
    const [inputValue, setInputValue] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [isImageMode, setIsImageMode] = useState(false);
    const [audioLoadingId, setAudioLoadingId] = useState<string | null>(null);
    const [playingMessageId, setPlayingMessageId] = useState<string | null>(null);

    // Call & Voice Input States
    const [isCallMode, setIsCallMode] = useState(false);
    const [callStatus, setCallStatus] = useState('idle'); // 'idle', 'listening', 'thinking', 'speaking'
    const [isRecording, setIsRecording] = useState(false);
    const [interimText, setInterimText] = useState('');
    const [hasSpeechSupport, setHasSpeechSupport] = useState(false);

    // Refs for synchronization inside async/event listeners
    const recognitionRef = useRef<any>(null);
    const messagesEndRef = useRef<HTMLDivElement>(null);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const audioRef = useRef<HTMLAudioElement | null>(null);
    
    const isCallModeRef = useRef(false);
    const callStatusRef = useRef('idle');
    const inputValueRef = useRef('');
    const interimTextRef = useRef('');
    const messagesRef = useRef(messages);

    // Sync state to refs
    useEffect(() => { isCallModeRef.current = isCallMode; }, [isCallMode]);
    useEffect(() => { callStatusRef.current = callStatus; }, [callStatus]);
    useEffect(() => { inputValueRef.current = inputValue; }, [inputValue]);
    useEffect(() => { interimTextRef.current = interimText; }, [interimText]);
    useEffect(() => { messagesRef.current = messages; }, [messages]);

    // Speech Recognition Setup
    useEffect(() => {
        if (typeof window !== 'undefined') {
            const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
            if (SpeechRecognition) {
                setHasSpeechSupport(true);
                const recognition = new SpeechRecognition();
                // Set continuous to FALSE to fix Android word duplication bugs
                recognition.continuous = false; 
                recognition.interimResults = true;
                recognition.lang = 'hy-AM'; 
                
                let silenceTimeout: any = null;

                recognition.onresult = (event: any) => {
                    let finalTranscript = '';
                    let currentInterim = '';

                    for (let i = event.resultIndex; i < event.results.length; ++i) {
                        if (event.results[i].isFinal) {
                            finalTranscript += event.results[i][0].transcript + ' ';
                        } else {
                            currentInterim += event.results[i][0].transcript;
                        }
                    }

                    if (finalTranscript) {
                        setInputValue(prev => {
                            const newVal = prev + (prev && !prev.endsWith(' ') ? ' ' : '') + finalTranscript;
                            inputValueRef.current = newVal;
                            return newVal;
                        });
                    }
                    
                    setInterimText(currentInterim);
                    interimTextRef.current = currentInterim;

                    // If in Call Mode, detect silence to trigger turn
                    if (isCallModeRef.current && callStatusRef.current === 'listening') {
                        clearTimeout(silenceTimeout);
                        silenceTimeout = setTimeout(() => {
                            recognition.stop(); 
                        }, 1000); // 1000ms gives a natural pause without cutting you off
                    }
                };

                recognition.onerror = (event: any) => {
                    console.error("Speech recognition error", event.error);
                    if (event.error !== 'no-speech') {
                        setIsRecording(false);
                        setInterimText('');
                        interimTextRef.current = '';
                    }
                };

                recognition.onend = async () => {
                    setIsRecording(false);
                    clearTimeout(silenceTimeout);
                    
                    // Handle Call Mode automated flow
                    if (isCallModeRef.current && callStatusRef.current === 'listening') {
                        const textToProcess = (inputValueRef.current + " " + interimTextRef.current).trim();

                        if (textToProcess) {
                            setInputValue('');
                            setInterimText('');
                            inputValueRef.current = '';
                            interimTextRef.current = '';
                            setCallStatus('thinking');

                            // 1. Add User Message
                            const newUserMsg = { id: Date.now().toString(), role: 'user', text: textToProcess };
                            const updatedMsgs = [...messagesRef.current, newUserMsg];
                            setMessages(updatedMsgs);
                            messagesRef.current = updatedMsgs;

                            try {
                                // 2. Get AI Reply
                                const botText = await generateGeminiResponse(updatedMsgs);
                                const botId = Date.now().toString();
                                const newBotMsg = { id: botId, role: 'bot', text: botText };
                                
                                setMessages(prev => {
                                    const next = [...prev, newBotMsg];
                                    messagesRef.current = next;
                                    return next;
                                });

                                // 3. Speak out loud if still in call mode
                                if (isCallModeRef.current) {
                                    setCallStatus('speaking');
                                    try {
                                        await playAudioAndWait(botText, botId);
                                    } catch (audioErr) {
                                        console.warn("Skipping TTS playback:", audioErr);
                                        await new Promise(resolve => setTimeout(resolve, 1500)); 
                                    }
                                }
                            } catch (error: any) {
                                let errorMsg = error.message || "Unknown error";
                                if (errorMsg.includes('401')) errorMsg = "API key is missing or invalid (401).";
                                setMessages(prev => [...prev, { id: Date.now().toString(), role: 'bot', text: `Sorry, an error occurred in the call: ${errorMsg}`, isError: true }]);
                            }

                            // 4. Back to listening
                            if (isCallModeRef.current) {
                                setCallStatus('listening');
                                try { recognition.start(); setIsRecording(true); } catch(e){}
                            }
                        } else {
                            // Empty transcript, restart listening
                            if (isCallModeRef.current && callStatusRef.current === 'listening') {
                                try { recognition.start(); setIsRecording(true); } catch(e){}
                            }
                        }
                    }
                };

                recognitionRef.current = recognition;
            }
        }
    }, []);

    // Core Audio Player Promise Wrapper
    const playAudioAndWait = (text: string, messageId: string) => {
        return new Promise<void>(async (resolve, reject) => {
            try {
                setAudioLoadingId(messageId);
                const audioUrl = await generateSpeechResponse(text);
                
                // Reuse the same audio element so the browser retains the "unlocked" state
                if (!audioRef.current) {
                    audioRef.current = new Audio();
                }
                
                audioRef.current.pause();
                audioRef.current.src = audioUrl;
                
                audioRef.current.onended = () => {
                    setPlayingMessageId(null);
                    resolve();
                };
                audioRef.current.onerror = (e) => {
                    setPlayingMessageId(null);
                    reject(new Error("Audio playback failed or was blocked."));
                };
                
                setAudioLoadingId(null);
                setPlayingMessageId(messageId);
                
                const playPromise = audioRef.current.play();
                if (playPromise !== undefined) {
                    playPromise.catch(e => reject(e));
                }
            } catch (error) {
                console.error("Audio Playback Error:", error);
                setAudioLoadingId(null);
                reject(error);
            }
        });
    };

    const toggleCallMode = () => {
        if (!audioRef.current) {
            audioRef.current = new Audio();
        }

        if (isCallMode) {
            setIsCallMode(false);
            setCallStatus('idle');
            recognitionRef.current?.stop();
            audioRef.current?.pause();
            setPlayingMessageId(null);
        } else {
            // Fix Android keyboard composition conflict by blurring the input
            textareaRef.current?.blur();
            
            // Prime audio synchronously during the user click gesture (1ms silent wav)
            audioRef.current.src = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
            audioRef.current.play().catch(() => {});

            setPlayingMessageId(null);
            setIsCallMode(true);
            setCallStatus('listening');
            setInputValue('');
            setInterimText('');
            try { 
                recognitionRef.current?.start(); 
                setIsRecording(true);
            } catch(e){}
        }
    };

    const toggleRecording = () => {
        if (isRecording) {
            recognitionRef.current?.stop();
        } else {
            // Fix Android keyboard composition conflict by blurring the input
            textareaRef.current?.blur();
            setInterimText('');
            try { recognitionRef.current?.start(); setIsRecording(true); } catch(e){}
        }
    };

    // Auto-scroll to bottom
    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    };

    useEffect(() => { scrollToBottom(); }, [messages, isLoading, callStatus]);

    // Auto-resize textarea
    useEffect(() => {
        if (textareaRef.current) {
            textareaRef.current.style.height = 'auto';
            textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 200)}px`;
        }
    }, [inputValue, interimText]);

    const handleSend = async () => {
        const currentInput = inputValue + (interimText ? (inputValue && !inputValue.endsWith(' ') ? ' ' : '') + interimText : '');
        if (!currentInput.trim() || isLoading) return;

        if (isRecording) {
            recognitionRef.current?.stop();
            setIsRecording(false);
            setInterimText('');
        }

        const userText = currentInput.trim();
        const newUserMessage = { id: Date.now().toString(), role: 'user', text: userText };
        
        const updatedMessages = [...messages, newUserMessage];
        setMessages(updatedMessages);
        setInputValue('');
        setIsLoading(true);

        const lowerText = userText.toLowerCase();
        const isImageCmd = lowerText.startsWith('/image ') || 
                           lowerText.includes('generate an image') || 
                           lowerText.includes('create an image') ||
                           lowerText.includes('draw an image');

        try {
            if (lowerText.startsWith('/video')) {
                setMessages(prev => [...prev, { id: Date.now().toString(), role: 'bot', text: "Video generation is not supported. Try generating an image instead!" }]);
            } else if (isImageMode || isImageCmd) {
                const prompt = lowerText.startsWith('/image ') ? userText.substring(7).trim() : userText;
                const imageUrl = await generateImageResponse(prompt);
                setMessages(prev => [...prev, { id: Date.now().toString(), role: 'bot', text: `Here is your image for: "${prompt}"`, imageUrl }]);
            } else {
                const responseText = await generateGeminiResponse(updatedMessages);
                setMessages(prev => [...prev, { id: Date.now().toString(), role: 'bot', text: responseText }]);
            }
        } catch (error: any) {
            let errorMessage = `Sorry, I encountered an error: ${error.message}. Please try again later.`;
            if (error.message.includes('401')) {
                errorMessage = "API Error 401 (Unauthorized): It looks like your API key is missing.";
            }
            setMessages(prev => [...prev, { id: Date.now().toString(), role: 'bot', text: errorMessage, isError: true }]);
        } finally {
            setIsLoading(false);
        }
    };

    const handleKeyDown = (e: any) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleSend();
        }
    };

    const clearChat = () => {
        setMessages([{ id: Date.now().toString(), role: 'bot', text: "Chat history cleared. What would you like to talk about now?" }]);
        if (audioRef.current) {
            audioRef.current.pause();
            setPlayingMessageId(null);
        }
    };

    const handlePlayAudio = async (message: any) => {
        if (!audioRef.current) {
            audioRef.current = new Audio();
        }

        if (playingMessageId === message.id) {
            audioRef.current?.pause();
            setPlayingMessageId(null);
            return;
        }

        // Prime audio synchronously during the user click gesture (1ms silent wav)
        audioRef.current.src = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
        audioRef.current.play().catch(() => {});

        try {
            await playAudioAndWait(message.text, message.id);
        } catch (error: any) {
            // Provide a softer, more descriptive error message when manual play fails
            setMessages(prev => [...prev, { id: Date.now().toString(), role: 'bot', text: `Audio playback failed: ${error.message}`, isError: true }]);
        }
    };

    return (
        <div className="flex flex-col h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-sans selection:bg-blue-200 dark:selection:bg-blue-900 relative">
            {/* Header */}
            <header className="flex items-center justify-between px-6 py-4 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-10 shadow-sm">
                <div className="flex items-center space-x-3">
                    <div className="bg-blue-600 p-2 rounded-xl text-white shadow-md shadow-blue-500/20">
                        <Sparkles size={20} />
                    </div>
                    <div>
                        <h1 className="font-bold text-lg leading-tight">AI Assistant</h1>
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">Ready to help</p>
                    </div>
                </div>
                <div className="flex items-center space-x-2">
                    {hasSpeechSupport && (
                        <button 
                            onClick={toggleCallMode}
                            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg font-medium transition-colors text-sm
                                ${isCallMode ? 'bg-red-100 text-red-600 hover:bg-red-200 dark:bg-red-900/30 dark:hover:bg-red-900/50' 
                                             : 'bg-green-100 text-green-700 hover:bg-green-200 dark:bg-green-900/30 dark:text-green-400 dark:hover:bg-green-900/50'}`}
                        >
                            {isCallMode ? <><PhoneOff size={16} /> End Call</> : <><Phone size={16} /> Call</>}
                        </button>
                    )}
                    <button 
                        onClick={clearChat}
                        className="p-2 text-slate-500 hover:text-red-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
                        title="Clear Chat"
                    >
                        <Trash2 size={20} />
                    </button>
                </div>
            </header>

            {/* Chat Area */}
            <main className={`flex-1 overflow-y-auto w-full p-4 md:p-6 scroll-smooth transition-all duration-300 ${isCallMode ? 'opacity-30 blur-sm pointer-events-none' : 'opacity-100'}`}>
                <div className="max-w-3xl mx-auto space-y-6 pb-4">
                    {messages.map((message) => (
                        <div key={message.id} className={`flex w-full ${message.role === 'user' ? 'justify-end' : 'justify-start'} animate-in fade-in slide-in-from-bottom-2 duration-300`}>
                            <div className={`flex max-w-[85%] md:max-w-[75%] items-end gap-2 ${message.role === 'user' ? 'flex-row-reverse' : 'flex-row'}`}>
                                <div className={`flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center shadow-sm
                                    ${message.role === 'user' ? 'bg-blue-600 text-white' : 'bg-indigo-100 text-indigo-600 dark:bg-indigo-900/50 dark:text-indigo-400'}`}>
                                    {message.role === 'user' ? <User size={16} /> : <Bot size={16} />}
                                </div>

                                <div className={`flex flex-col ${message.role === 'user' ? 'items-end' : 'items-start'}`}>
                                    <div className={`px-5 py-3.5 rounded-2xl whitespace-pre-wrap leading-relaxed shadow-sm text-[15px]
                                        ${message.role === 'user' ? 'bg-blue-600 text-white rounded-br-sm text-left' : 
                                          message.isError ? 'bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 rounded-bl-sm border border-red-100 dark:border-red-900/50' : 
                                          'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-bl-sm text-slate-800 dark:text-slate-200'}`}>
                                        {message.text}
                                        {message.imageUrl && (
                                            <div className="mt-3 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
                                                <img src={message.imageUrl} alt="AI Generated" className="w-full h-auto object-contain" />
                                            </div>
                                        )}
                                    </div>
                                    
                                    {message.role === 'bot' && !message.isError && (
                                        <button
                                            onClick={() => handlePlayAudio(message)}
                                            disabled={audioLoadingId === message.id}
                                            className="mt-1.5 p-1.5 text-slate-400 hover:text-blue-500 hover:bg-blue-50 dark:hover:bg-slate-800 rounded-full transition-colors flex items-center gap-1.5 text-xs font-medium"
                                            title={playingMessageId === message.id ? "Stop Audio" : "Read Aloud"}
                                        >
                                            {audioLoadingId === message.id ? <Loader2 size={16} className="animate-spin" /> : 
                                             playingMessageId === message.id ? <Square size={16} className="fill-current" /> : <Volume2 size={16} />}
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>
                    ))}
                    
                    {isLoading && (
                        <div className="flex justify-start animate-in fade-in duration-300 w-full">
                            <div className="flex max-w-[85%] md:max-w-[75%] items-end gap-2 flex-row">
                                <div className="flex-shrink-0 w-8 h-8 rounded-full bg-indigo-100 text-indigo-600 dark:bg-indigo-900/50 dark:text-indigo-400 flex items-center justify-center shadow-sm">
                                    <Bot size={16} />
                                </div>
                                <div className="px-5 py-4 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl rounded-bl-sm shadow-sm flex items-center gap-1.5">
                                    <span className="w-1.5 h-1.5 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></span>
                                    <span className="w-1.5 h-1.5 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></span>
                                    <span className="w-1.5 h-1.5 bg-slate-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></span>
                                </div>
                            </div>
                        </div>
                    )}
                    <div ref={messagesEndRef} />
                </div>
            </main>

            {/* Dynamic Footer Area */}
            <footer className="bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 w-full relative z-20">
                {isCallMode ? (
                    <div className="max-w-xl mx-auto w-full flex flex-col items-center py-8 px-4 gap-6 animate-in slide-in-from-bottom-4 fade-in duration-300">
                        <div className={`relative flex items-center justify-center w-24 h-24 rounded-full shadow-lg transition-all duration-500
                            ${callStatus === 'listening' ? 'bg-blue-100 text-blue-600 shadow-blue-500/30 dark:bg-blue-900/30' : 
                              callStatus === 'thinking' ? 'bg-purple-100 text-purple-600 shadow-purple-500/30 dark:bg-purple-900/30' : 
                              'bg-green-100 text-green-600 shadow-green-500/30 dark:bg-green-900/30'}`}>
                            
                            {callStatus === 'listening' && <div className="absolute inset-0 rounded-full border-4 border-blue-500/50 animate-ping opacity-20"></div>}
                            {callStatus === 'speaking' && <div className="absolute inset-0 rounded-full border-4 border-green-500/50 animate-ping opacity-20 duration-1000"></div>}

                            {callStatus === 'thinking' ? <Loader2 size={40} className="animate-spin" /> : 
                             callStatus === 'speaking' ? <Volume2 size={40} className="animate-pulse" /> : 
                             <Mic size={40} />}
                        </div>
                        
                        <div className="text-center">
                            <h3 className="text-xl font-bold text-slate-800 dark:text-slate-200">
                                {callStatus === 'listening' ? 'Listening...' : 
                                 callStatus === 'thinking' ? 'Thinking...' : 'Speaking...'}
                            </h3>
                            <p className="text-sm text-slate-500 dark:text-slate-400 h-6 mt-1 max-w-[300px] overflow-hidden text-ellipsis whitespace-nowrap">
                                {callStatus === 'listening' && (inputValue || interimText || 'Speak now...')}
                            </p>
                        </div>
                        
                        <button 
                            onClick={toggleCallMode}
                            className="mt-2 px-8 py-3 bg-red-500 hover:bg-red-600 text-white rounded-full font-bold shadow-md shadow-red-500/20 transition-all flex items-center gap-2"
                        >
                            <PhoneOff size={20} /> End Call
                        </button>
                    </div>
                ) : (
                    <div className="p-4">
                        <div className="max-w-3xl mx-auto relative flex flex-col bg-slate-100 dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 focus-within:ring-2 focus-within:ring-blue-500/50 focus-within:border-blue-500 transition-all shadow-sm overflow-hidden">
                            <textarea
                                ref={textareaRef}
                                value={inputValue + (interimText ? (inputValue && !inputValue.endsWith(' ') && !interimText.startsWith(' ') ? ' ' : '') + interimText : '')}
                                onChange={(e) => {
                                    setInputValue(e.target.value);
                                    if (isRecording) {
                                        recognitionRef.current?.stop();
                                        setIsRecording(false);
                                        setInterimText('');
                                    }
                                }}
                                onKeyDown={handleKeyDown}
                                placeholder={isImageMode ? "Describe the image to generate..." : "Message AI Assistant..."}
                                className="w-full max-h-[300px] min-h-[60px] bg-transparent border-none focus:outline-none focus:ring-0 resize-none p-4 text-slate-900 dark:text-slate-100 placeholder:text-slate-500 text-base"
                                rows={1}
                                disabled={isLoading}
                            />
                            
                            {/* Action Bar Underneath */}
                            <div className="flex items-center justify-between px-2 pb-2">
                                <div className="flex items-center gap-1">
                                    <button
                                        onClick={() => setIsImageMode(!isImageMode)}
                                        className={`p-2.5 rounded-xl transition-all flex items-center justify-center
                                            ${isImageMode ? 'bg-purple-100 text-purple-600 dark:bg-purple-500/20 dark:text-purple-400' : 'text-slate-500 hover:bg-slate-200 dark:text-slate-400 dark:hover:bg-slate-700'}`}
                                        title={isImageMode ? "Switch to Text" : "Switch to Image"}
                                    >
                                        {isImageMode ? <ImageIcon size={20} /> : <MessageSquare size={20} />}
                                    </button>
                                    
                                    {hasSpeechSupport && (
                                        <button
                                            onClick={toggleRecording}
                                            className={`p-2.5 px-3 rounded-xl transition-all flex items-center justify-center
                                                ${isRecording ? 'bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400 animate-pulse' : 'text-slate-500 hover:bg-slate-200 dark:text-slate-400 dark:hover:bg-slate-700'}`}
                                            title={isRecording ? "Stop Recording" : "Start Voice Input"}
                                        >
                                            <Mic size={20} />
                                            {isRecording && <span className="ml-2 text-sm font-medium">Listening...</span>}
                                        </button>
                                    )}
                                </div>
                                
                                <button
                                    onClick={handleSend}
                                    disabled={(!inputValue.trim() && !interimText.trim()) || isLoading}
                                    className={`p-2.5 px-4 text-white rounded-xl transition-all disabled:cursor-not-allowed shadow-sm flex items-center justify-center gap-2 font-medium
                                        ${isImageMode ? 'bg-purple-600 hover:bg-purple-700 disabled:bg-slate-300 dark:disabled:bg-slate-700' : 'bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 dark:disabled:bg-slate-700'}`}
                                >
                                    {isLoading ? <Loader2 size={18} className="animate-spin" /> : <><Send size={18} /> Send</>}
                                </button>
                            </div>
                        </div>
                        <div className="max-w-3xl mx-auto mt-2 text-center">
                            <p className="text-xs text-slate-400 dark:text-slate-500">
                                AI can make mistakes. Consider verifying important information.
                            </p>
                        </div>
                    </div>
                )}
            </footer>
        </div>
    );
}
