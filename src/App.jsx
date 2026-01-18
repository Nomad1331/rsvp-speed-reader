import React, { useState, useEffect, useRef } from 'react';
import { Play, Pause, RotateCcw, Upload, Menu, X } from 'lucide-react';

export default function RSVPReader() {
  const [text, setText] = useState('');
  const [words, setWords] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [wpm, setWpm] = useState(700);
  const [customWpm, setCustomWpm] = useState('700');
  const [menuOpen, setMenuOpen] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [loadingProgress, setLoadingProgress] = useState('');
  const [showQuestion, setShowQuestion] = useState(false);
  const [currentQuestion, setCurrentQuestion] = useState('');
  const [currentAnswer, setCurrentAnswer] = useState('');
  const [qaHistory, setQaHistory] = useState([]);
  const [showResults, setShowResults] = useState(false);
  const [sections, setSections] = useState([]);
  const [currentSectionIndex, setCurrentSectionIndex] = useState(0);
  const intervalRef = useRef(null);
  const fileInputRef = useRef(null);
  const countdownRef = useRef(null);

  const delay = (60 / wpm) * 1000;

  // Parse structured text with questions
  const parseStructuredText = (content) => {
    const lines = content.split('\n');
    const parsed = [];
    let currentSection = { type: null, content: '' };
    
    lines.forEach(line => {
      const trimmed = line.trim();
      
      if (trimmed === '===TEXT===') {
        // Save previous section if exists
        if (currentSection.type && currentSection.content.trim()) {
          parsed.push({ ...currentSection, content: currentSection.content.trim() });
        }
        currentSection = { type: 'text', content: '' };
      } else if (trimmed === '===QUESTION===') {
        // Save previous section if exists
        if (currentSection.type && currentSection.content.trim()) {
          parsed.push({ ...currentSection, content: currentSection.content.trim() });
        }
        currentSection = { type: 'question', content: '' };
      } else if (trimmed === '===END===') {
        // Save final section
        if (currentSection.type && currentSection.content.trim()) {
          parsed.push({ ...currentSection, content: currentSection.content.trim() });
        }
      } else if (trimmed && currentSection.type) {
        // Add line to current section
        currentSection.content += (currentSection.content ? ' ' : '') + trimmed;
      }
    });
    
    return parsed;
  };

  const getCurrentWord = () => {
    if (words.length === 0 || currentIndex >= words.length) return null;
    const word = words[currentIndex];
    
    const orpIndex = Math.floor((word.length - 1) / 2);
    
    const before = word.slice(0, orpIndex);
    const orp = word[orpIndex];
    const after = word.slice(orpIndex + 1);
    
    return { before, orp, after, word };
  };

  const currentWord = getCurrentWord();

  useEffect(() => {
    if (isPlaying && words.length > 0 && countdown === 0) {
      const word = words[currentIndex];
      const endsWithComma = word?.endsWith(',');
      const endsWithPeriod = word?.endsWith('.') || word?.endsWith('!') || word?.endsWith('?');
      const endsWithSemicolon = word?.endsWith(';') || word?.endsWith(':');
      
      // Calculate how long to show this word
      let displayTime = delay;
      if (endsWithComma || endsWithSemicolon) {
        displayTime = delay * 1.5; // 50% longer
      } else if (endsWithPeriod) {
        displayTime = delay * 4; // 4x longer
      }
      
      intervalRef.current = setTimeout(() => {
        setCurrentIndex((prev) => {
          if (prev >= words.length - 1) {
            setIsPlaying(false);
            return prev;
          }
          return prev + 1;
        });
      }, displayTime);
    } else {
      if (intervalRef.current) {
        clearTimeout(intervalRef.current);
      }
    }

    return () => {
      if (intervalRef.current) {
        clearTimeout(intervalRef.current);
      }
    };
  }, [isPlaying, words.length, delay, countdown, currentIndex]);

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsLoading(true);
    setLoadingProgress('Reading file...');

    try {
      if (file.type === 'application/pdf') {
        setLoadingProgress('Loading PDF library...');
        const pdfjsLib = await import('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js');
        pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

        setLoadingProgress('Parsing PDF...');
        const arrayBuffer = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
        
        setLoadingProgress(`Extracting text from ${pdf.numPages} pages...`);
        let fullText = '';
        
        for (let i = 1; i <= pdf.numPages; i++) {
          setLoadingProgress(`Processing page ${i} of ${pdf.numPages}...`);
          const page = await pdf.getPage(i);
          const textContent = await page.getTextContent();
          const pageText = textContent.items.map(item => item.str).join(' ');
          fullText += pageText + ' ';
        }

        if (!fullText.trim()) {
          throw new Error('No text found in PDF. It might be an image-based PDF.');
        }

        setLoadingProgress('Processing words...');
        setText(fullText);
        
        // Check if text has structured format
        if (fullText.includes('===TEXT===') || fullText.includes('===QUESTION===')) {
          const parsed = parseStructuredText(fullText);
          setSections(parsed);
          setCurrentSectionIndex(0);
          
          const firstText = parsed.find(s => s.type === 'text');
          if (firstText) {
            const wordsArray = firstText.content.split(/\s+/).filter(w => w.length > 0);
            setWords(wordsArray);
          }
        } else {
          setSections([]);
          const wordsArray = fullText.split(/\s+/).filter(w => w.length > 0);
          setWords(wordsArray);
        }
        
        setCurrentIndex(0);
        setIsPlaying(false);
        setMenuOpen(false);
        setLoadingProgress('');
        setQaHistory([]);
      } else if (file.type === 'text/plain') {
        const content = await file.text();
        setText(content);
        
        if (content.includes('===TEXT===') || content.includes('===QUESTION===')) {
          const parsed = parseStructuredText(content);
          setSections(parsed);
          setCurrentSectionIndex(0);
          
          const firstText = parsed.find(s => s.type === 'text');
          if (firstText) {
            const wordsArray = firstText.content.split(/\s+/).filter(w => w.length > 0);
            setWords(wordsArray);
          }
        } else {
          setSections([]);
          const wordsArray = content.split(/\s+/).filter(w => w.length > 0);
          setWords(wordsArray);
        }
        
        setCurrentIndex(0);
        setIsPlaying(false);
        setMenuOpen(false);
        setQaHistory([]);
      } else {
        throw new Error('Please upload a PDF or TXT file');
      }
    } catch (error) {
      console.error('File upload error:', error);
      alert(`Error: ${error.message || 'Failed to read file. Try a smaller PDF or convert to TXT.'}`);
      setLoadingProgress('');
    } finally {
      setIsLoading(false);
    }
  };

  const handlePaste = (e) => {
    const pastedText = e.target.value;
    setText(pastedText);
    
    // Check if text has structured format
    if (pastedText.includes('===TEXT===') || pastedText.includes('===QUESTION===')) {
      const parsed = parseStructuredText(pastedText);
      console.log('Parsed sections:', parsed);
      setSections(parsed);
      setCurrentSectionIndex(0);
      
      // Load first text section
      const firstText = parsed.find(s => s.type === 'text');
      if (firstText) {
        const wordsArray = firstText.content.split(/\s+/).filter(w => w.length > 0);
        console.log('First section has', wordsArray.length, 'words');
        setWords(wordsArray);
      }
    } else {
      // Regular text without structure
      setSections([]);
      const wordsArray = pastedText.split(/\s+/).filter(w => w.length > 0);
      setWords(wordsArray);
    }
    
    setCurrentIndex(0);
    setIsPlaying(false);
    setQaHistory([]);
  };

  const togglePlay = () => {
    if (words.length === 0) {
      setMenuOpen(true);
      return;
    }
    if (currentIndex >= words.length - 1) {
      setCurrentIndex(0);
    }
    
    if (!isPlaying) {
      // Start countdown
      setCountdown(5);
      setIsPlaying(true);
      setMenuOpen(false);
      
      countdownRef.current = setInterval(() => {
        setCountdown((prev) => {
          if (prev <= 1) {
            clearInterval(countdownRef.current);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } else {
      // Pause immediately
      setIsPlaying(false);
      setCountdown(0);
      if (countdownRef.current) {
        clearInterval(countdownRef.current);
      }
    }
  };

  const handleAnswerSubmit = () => {
    setQaHistory([...qaHistory, { question: currentQuestion, answer: currentAnswer }]);
    setCurrentAnswer('');
    setShowQuestion(false);
    
    // Continue to next section
    if (currentSectionIndex < sections.length - 1) {
      const nextSection = sections[currentSectionIndex + 1];
      if (nextSection.type === 'text') {
        const wordsArray = nextSection.content.split(/\s+/).filter(w => w.length > 0);
        setWords(wordsArray);
        setCurrentIndex(0);
        setCurrentSectionIndex(currentSectionIndex + 1);
        
        // Auto-start after answering
        setTimeout(() => {
          setCountdown(5);
          setIsPlaying(true);
          countdownRef.current = setInterval(() => {
            setCountdown((prev) => {
              if (prev <= 1) {
                clearInterval(countdownRef.current);
                return 0;
              }
              return prev - 1;
            });
          }, 1000);
        }, 500);
      } else if (nextSection.type === 'question') {
        // Another question immediately
        setCurrentQuestion(nextSection.content);
        setShowQuestion(true);
        setCurrentSectionIndex(currentSectionIndex + 1);
      }
    } else {
      // Done with all sections
      setShowResults(true);
    }
  };

  const reset = () => {
    setCurrentIndex(0);
    setIsPlaying(false);
    setCountdown(0);
    setShowQuestion(false);
    setShowResults(false);
    setQaHistory([]);
    setCurrentSectionIndex(0);
    if (countdownRef.current) {
      clearInterval(countdownRef.current);
    }
  };

  const handleWpmChange = (newWpm) => {
    setWpm(newWpm);
    setCustomWpm(newWpm.toString());
  };

  const handleCustomWpmChange = (e) => {
    const value = e.target.value;
    setCustomWpm(value);
    const numValue = parseInt(value);
    if (!isNaN(numValue) && numValue > 0 && numValue <= 2000) {
      setWpm(numValue);
    }
  };

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyPress = (e) => {
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.code === 'Escape') {
        setIsPlaying(false);
      } else if (e.code === 'KeyR') {
        reset();
      }
    };

    window.addEventListener('keydown', handleKeyPress);
    return () => window.removeEventListener('keydown', handleKeyPress);
  }, [words.length, currentIndex, isPlaying]);

  return (
    <div className="min-h-screen bg-black text-white flex items-center justify-center relative overflow-hidden">
      {/* Hamburger Menu Button */}
      <button
        onClick={() => setMenuOpen(!menuOpen)}
        className="fixed top-4 left-4 z-50 p-3 bg-gray-900 bg-opacity-80 hover:bg-opacity-100 rounded-lg transition-all"
      >
        {menuOpen ? <X size={24} /> : <Menu size={24} />}
      </button>

      {/* Slide-out Menu */}
      <div
        className={`fixed top-0 left-0 h-full w-80 bg-gray-900 z-40 transform transition-transform duration-300 ease-in-out overflow-y-auto ${
          menuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-6 pt-20">
          <h2 className="text-xl font-bold mb-6">RSVP Speed Reader</h2>
          
          {/* File Upload */}
          <div className="mb-6">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.txt"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={isLoading}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-gray-800 hover:bg-gray-700 disabled:bg-gray-700 disabled:cursor-not-allowed rounded-lg transition-colors"
            >
              <Upload size={20} />
              {isLoading ? 'Loading...' : 'Upload PDF or TXT'}
            </button>
            {loadingProgress && (
              <div className="mt-2 text-xs text-gray-400 text-center">
                {loadingProgress}
              </div>
            )}
          </div>

          {/* Text Input */}
          <textarea
            value={text}
            onChange={handlePaste}
            placeholder="Or paste your text here...

Format with questions:
===TEXT===
Your passage text here...
===QUESTION===
Your question here?
===TEXT===
Next passage...
===END==="
            className="w-full h-40 bg-gray-800 border border-gray-700 rounded-lg p-4 text-sm resize-none focus:outline-none focus:border-gray-600 mb-6"
          />

          {/* WPM Controls */}
          <div className="mb-6">
            <label className="block text-sm text-gray-400 mb-3">Reading Speed (WPM)</label>
            <div className="grid grid-cols-3 gap-2 mb-3">
              {[300, 500, 700, 900, 1200, 1500].map((speed) => (
                <button
                  key={speed}
                  onClick={() => handleWpmChange(speed)}
                  className={`px-3 py-2 rounded-lg transition-colors text-sm ${
                    wpm === speed
                      ? 'bg-red-600 text-white'
                      : 'bg-gray-800 hover:bg-gray-700'
                  }`}
                >
                  {speed}
                </button>
              ))}
            </div>
            <input
              type="number"
              value={customWpm}
              onChange={handleCustomWpmChange}
              placeholder="Custom WPM"
              min="1"
              max="2000"
              className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2 text-sm focus:outline-none focus:border-gray-600"
            />
          </div>

          {/* Playback Controls */}
          <div className="space-y-3 mb-6">
            <button
              onClick={togglePlay}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-red-600 hover:bg-red-700 rounded-lg transition-colors"
            >
              {isPlaying ? <Pause size={20} /> : <Play size={20} />}
              {isPlaying ? 'Pause' : 'Play'}
            </button>
            
            <button
              onClick={reset}
              disabled={words.length === 0}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-gray-800 hover:bg-gray-700 disabled:bg-gray-800 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors"
            >
              <RotateCcw size={20} />
              Reset
            </button>
          </div>

          {/* Progress */}
          {words.length > 0 && (
            <div className="mb-4">
              <div className="text-sm text-gray-400 mb-2">
                Word {currentIndex + 1} of {words.length}
              </div>
              <div className="w-full bg-gray-800 rounded-full h-2">
                <div
                  className="bg-red-600 h-2 rounded-full transition-all duration-100"
                  style={{ width: `${((currentIndex + 1) / words.length) * 100}%` }}
                />
              </div>
            </div>
          )}

          {/* Keyboard Shortcuts */}
          <div className="text-xs text-gray-500 space-y-1">
            <div>Space: Play/Pause</div>
            <div>R: Reset</div>
            <div>Esc: Stop</div>
          </div>
        </div>
      </div>

      {/* Main Reading Area */}
      <div className="w-full h-full flex items-center justify-center relative">
        {/* Vertical markers - positioned away from text */}
        <div className="absolute left-1/2 w-px bg-gray-600" style={{ height: '180px', top: 'calc(50% - 280px)', transform: 'translateX(-0.5px)' }} />
        <div className="absolute left-1/2 w-px bg-gray-600" style={{ height: '180px', top: 'calc(50% + 100px)', transform: 'translateX(-0.5px)' }} />
        
        <div className="text-center px-4">
          {countdown > 0 ? (
            <div className="text-4xl sm:text-5xl md:text-6xl font-bold text-red-500">
              Get Ready
            </div>
          ) : currentWord ? (
            <div className="text-4xl sm:text-5xl md:text-6xl lg:text-7xl font-mono tracking-wider inline-flex items-center">
              <span className="text-white text-right overflow-hidden" style={{ minWidth: '40vw', maxWidth: '40vw', display: 'inline-block' }}>
                {currentWord.before}
              </span>
              <span className="text-red-500 mx-0 flex-shrink-0">
                {currentWord.orp}
              </span>
              <span className="text-white text-left overflow-hidden" style={{ minWidth: '40vw', maxWidth: '40vw', display: 'inline-block' }}>
                {currentWord.after}
              </span>
            </div>
          ) : (
            <div className="text-lg sm:text-xl text-gray-600 px-4">
              Press menu to upload or paste text
            </div>
          )}
        </div>
      </div>

      {/* Minimal word counter in bottom right corner */}
      {words.length > 0 && (
        <div className="fixed bottom-3 right-3 text-xs text-gray-700 opacity-30">
          {currentIndex + 1}/{words.length}
        </div>
      )}
    </div>
  );
}
