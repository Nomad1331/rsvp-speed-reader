import React, { useState, useEffect, useRef } from 'react';
import { Play, Pause, RotateCcw, Upload, Menu, X } from 'lucide-react';

interface Section {
  type: 'text' | 'question';
  content: string;
}

interface QAHistoryItem {
  question: string;
  answer: string;
}

export default function RSVPReader(): JSX.Element {
  const [text, setText] = useState<string>('');
  const [words, setWords] = useState<string[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [wpm, setWpm] = useState<number>(700);
  const [customWpm, setCustomWpm] = useState<string>('700');
  const [menuOpen, setMenuOpen] = useState<boolean>(false);
  const [countdown, setCountdown] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [loadingProgress, setLoadingProgress] = useState<string>('');
  // Q&A feature
  const [sections, setSections] = useState<Section[]>([]);
  const [currentSectionIndex, setCurrentSectionIndex] = useState<number>(0);
  const [showQuestionModal, setShowQuestionModal] = useState<boolean>(false);
  const [currentAnswer, setCurrentAnswer] = useState<string>('');
  const [qaHistory, setQaHistory] = useState<QAHistoryItem[]>([]);
  const [showResults, setShowResults] = useState<boolean>(false);
  const [sectionComplete, setSectionComplete] = useState<boolean>(false);

  // Groq Integration State
  const [groqApiKey, setGroqApiKey] = useState<string>('');
  const [aiDifficulty, setAiDifficulty] = useState<string>('medium');
  const [numQuestions, setNumQuestions] = useState<number>(3);
  const [useAiForQuestions, setUseAiForQuestions] = useState<boolean>(false); // Toggle to enable/disable AI

  const intervalRef = useRef<NodeJS.Timeout | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const countdownRef = useRef<NodeJS.Timeout | null>(null);

  const delay = (60 / wpm) * 1000;

  const getCurrentWord = (): { before: string; orp: string; after: string; word: string } | null => {
    if (words.length === 0 || currentIndex >= words.length) return null;
    const word = words[currentIndex];
    const orpIndex = Math.floor((word.length - 1) / 2);
    const before = word.slice(0, orpIndex);
    const orp = word[orpIndex];
    const after = word.slice(orpIndex + 1);
    return { before, orp, after, word };
  };

  const currentWord = getCurrentWord();

  // Parse structured text
  const parseStructuredText = (content: string): Section[] => {
    const lines = content.split('\n');
    const parsed: Section[] = [];
    let currentSection: Section = { type: null as any, content: '' };
    let insideSection = false;

    lines.forEach((line) => {
      const trimmed = line.trim();
      if (trimmed === '===TEXT===') {
        // Save previous section if exists
        if (currentSection.type && currentSection.content.trim()) {
          parsed.push({ ...currentSection, content: currentSection.content.trim() });
        }
        currentSection = { type: 'text', content: '' };
        insideSection = true;
      } else if (trimmed === '===QUESTION===') {
        // Save previous section if exists
        if (currentSection.type && currentSection.content.trim()) {
          parsed.push({ ...currentSection, content: currentSection.content.trim() });
        }
        currentSection = { type: 'question', content: '' };
        insideSection = true;
      } else if (trimmed === '===END===') {
        // Save final section
        if (currentSection.type && currentSection.content.trim()) {
          parsed.push({ ...currentSection, content: currentSection.content.trim() });
        }
        insideSection = false;
      } else if (trimmed && insideSection) {
        // Add line to current section
        currentSection.content += (currentSection.content ? ' ' : '') + trimmed;
      }
    });

    console.log('Parsed sections:', parsed);
    return parsed;
  };

  // Main playback effect
  useEffect(() => {
    if (isPlaying && words.length > 0 && countdown === 0) {
      if (currentIndex >= words.length) {
        setIsPlaying(false);
        setSectionComplete(true);
        return;
      }
      const word = words[currentIndex];
      const endsWithComma = word?.endsWith(',');
      const endsWithPeriod = word?.endsWith('.') || word?.endsWith('!') || word?.endsWith('?');
      const endsWithSemicolon = word?.endsWith(';') || word?.endsWith(':');
      let displayTime = delay;
      if (endsWithComma || endsWithSemicolon) {
        displayTime = delay * 1.5;
      } else if (endsWithPeriod) {
        displayTime = delay * 4;
      }
      intervalRef.current = setTimeout(() => {
        setCurrentIndex((prev) => prev + 1);
      }, displayTime);
    }
    return () => {
      if (intervalRef.current) clearTimeout(intervalRef.current);
    };
  }, [isPlaying, words.length, delay, countdown, currentIndex]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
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
          const pageText = textContent.items.map((item) => item.str).join(' ');
          fullText += pageText + ' ';
        }
        if (!fullText.trim()) {
          throw new Error('No text found in PDF.');
        }
        processText(fullText);
      } else if (file.type === 'text/plain') {
        const content = await file.text();
        processText(content);
      } else {
        throw new Error('Please upload a PDF or TXT file');
      }
    } catch (error) {
      alert(`Error: ${(error as Error).message}`);
    } finally {
      setIsLoading(false);
      setLoadingProgress('');
      setMenuOpen(false);
    }
  };

  const processText = (content: string) => {
    setText(content);
    if (content.includes('===TEXT===') || content.includes('===QUESTION===')) {
      const parsed = parseStructuredText(content);
      setSections(parsed);
      setCurrentSectionIndex(0);
      const firstText = parsed.find((s) => s.type === 'text');
      if (firstText) {
        const wordsArray = firstText.content.split(/\s+/).filter((w) => w.length > 0);
        setWords(wordsArray);
      }
    } else {
      // If no manual format and AI is enabled, send to AI
      if (useAiForQuestions && groqApiKey.trim()) {
        generateQuestionsWithAI(content);
      } else {
        // Fallback: treat the whole text as one block to read without questions
        setSections([]);
        const wordsArray = content.split(/\s+/).filter((w) => w.length > 0);
        setWords(wordsArray);
        setCurrentIndex(0);
        setSectionComplete(false);
        setQaHistory([]);
      }
    }
    setCurrentIndex(0);
    setSectionComplete(false);
    setQaHistory([]);
  };

  const handlePaste = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    processText(e.target.value);
  };

  const togglePlay = () => {
    if (words.length === 0) {
      setMenuOpen(true);
      return;
    }
    if (currentIndex >= words.length - 1) {
      setCurrentIndex(0);
      setSectionComplete(false);
    }
    if (!isPlaying) {
      setCountdown(5);
      setIsPlaying(true);
      setMenuOpen(false);
      countdownRef.current = setInterval(() => {
        setCountdown((prev) => {
          if (prev <= 1) {
            if (countdownRef.current) clearInterval(countdownRef.current);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } else {
      setIsPlaying(false);
      setCountdown(0);
      if (countdownRef.current) clearInterval(countdownRef.current);
    }
  };

  const reset = () => {
    setCurrentIndex(0);
    setIsPlaying(false);
    setCountdown(0);
    setSectionComplete(false);
    if (countdownRef.current) clearInterval(countdownRef.current);
  };

  const handleContinue = () => {
    // Check if we're at the end
    if (currentSectionIndex >= sections.length - 1) {
      if (qaHistory.length > 0) {
        setShowResults(true);
      }
      return;
    }
    const nextSection = sections[currentSectionIndex + 1];
    if (nextSection.type === 'question') {
      setShowQuestionModal(true);
    } else {
      // Next text section
      const wordsArray = nextSection.content.split(/\s+/).filter((w) => w.length > 0);
      setWords(wordsArray);
      setCurrentIndex(0);
      setCurrentSectionIndex(currentSectionIndex + 1);
      setSectionComplete(false);
      setTimeout(() => {
        setCountdown(5);
        setIsPlaying(true);
        countdownRef.current = setInterval(() => {
          setCountdown((prev) => {
            if (prev <= 1) {
              if (countdownRef.current) clearInterval(countdownRef.current);
              return 0;
            }
            return prev - 1;
          });
        }, 1000);
      }, 100);
    }
  };

  const handleAnswerSubmit = () => {
    const currentQuestion = sections[currentSectionIndex + 1];
    if (currentQuestion) {
      setQaHistory([
        ...qaHistory,
        {
          question: currentQuestion.content,
          answer: currentAnswer,
        },
      ]);
    }
    setCurrentAnswer('');
    setShowQuestionModal(false);
    setCurrentSectionIndex(currentSectionIndex + 1);
    setSectionComplete(true); // Mark as complete to show continue button
  };

  const handleWpmChange = (newWpm: number) => {
    setWpm(newWpm);
    setCustomWpm(newWpm.toString());
  };

  const handleCustomWpmChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setCustomWpm(value);
    const numValue = parseInt(value);
    if (!isNaN(numValue) && numValue > 0 && numValue <= 2000) {
      setWpm(numValue);
    }
  };

  // Function to generate questions using Groq API
  const generateQuestionsWithAI = async (textContent: string) => {
    setIsLoading(true);
    setLoadingProgress('Sending text to Groq for question generation...');
    try {
      // Validate API Key
      if (!groqApiKey.trim()) {
        throw new Error('Groq API key is required for AI question generation.');
      }

      // Construct the prompt for Groq
      // This is a simplified example. You might need to adjust the model name and parameters.
      const prompt = `
Generate exactly ${numQuestions} short, factual questions based on the following text. Make the questions moderately challenging according to a "${aiDifficulty}" level. Output ONLY in this exact format, with no additional text:

===TEXT===
${textContent}
===QUESTION===
[Question 1 based on the text?]
===TEXT===
${textContent} <!-- Or perhaps a relevant snippet if handling long texts -->
===QUESTION===
[Question 2 based on the text?]
<!-- Repeat N times -->

Here is the text:
${textContent}
`;

      console.log("Sending prompt to Groq:", prompt); // Log for debugging

      // Call the Groq API
      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${groqApiKey}`, // Use the API key provided by the user
        },
        body: JSON.stringify({
          model: "llama3-8b-8192", // Example model, check Groq's documentation for available models
          messages: [
            {
              role: "user",
              content: prompt,
            },
          ],
          max_tokens: 500, // Adjust based on expected output length
          temperature: 0.7, // Adjust creativity
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error?.message || `Groq API error: ${response.statusText}`);
      }

      const data = await response.json();
      const aiGeneratedContent = data.choices?.[0]?.message?.content || '';

      console.log("Groq Raw Response:", data); // Log raw response for debugging

      // Parse the content received from Groq using the existing parser
      const parsedSections = parseStructuredText(aiGeneratedContent);

      if (parsedSections.length === 0) {
         throw new Error("Groq did not return any valid text or questions in the expected format.");
      }

      setSections(parsedSections);
      setCurrentSectionIndex(0);
      const firstText = parsedSections.find((s) => s.type === 'text');
      if (firstText) {
        const wordsArray = firstText.content.split(/\s+/).filter((w) => w.length > 0);
        setWords(wordsArray);
        setCurrentIndex(0); // Reset index for the first chunk
      } else {
          // Handle case where Groq didn't return an initial text block
          alert("Groq did not provide initial text to read. Please try again or check the input.");
          setSections([]);
          setWords([]);
      }

    } catch (error) {
      console.error("Error generating questions with Groq:", error);
      alert(`Error generating questions: ${error.message}\n\nFalling back to standard reading mode.`);
      // Fallback: treat the whole text as one block to read without questions
      const wordsArray = textContent.split(/\s+/).filter((w) => w.length > 0);
      setWords(wordsArray);
      setSections([]); // Clear sections so Q&A features don't activate
      setCurrentIndex(0);
    } finally {
      setIsLoading(false);
      setLoadingProgress('');
    }
  };

  useEffect(() => {
    const handleKeyPress = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !showQuestionModal) {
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
  }, [words.length, currentIndex, isPlaying, showQuestionModal]);

  return (
    <div className="min-h-screen bg-black text-white flex items-center justify-center relative overflow-hidden">
      {/* Hamburger Menu */}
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
          <h2 className="text-xl font-bold mb-6">RSVP Speed Reader + AI Q&A</h2>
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
              <div className="mt-2 text-xs text-gray-400 text-center">{loadingProgress}</div>
            )}
          </div>
          <textarea
            value={text}
            onChange={handlePaste}
            placeholder="Paste text here...
With questions:
===TEXT===
Your text...
===QUESTION===
Question?
===TEXT===
More text...
===END==="
            className="w-full h-40 bg-gray-800 border border-gray-700 rounded-lg p-4 text-sm resize-none focus:outline-none focus:border-gray-600 mb-6"
          />

          {/* --- NEW GROQ SETTINGS SECTION --- */}
          <div className="mb-6">
            <label className="block text-sm text-gray-400 mb-2">Groq AI Settings</label>
            <div className="mb-3">
              <input
                type="text"
                value={groqApiKey}
                onChange={(e) => setGroqApiKey(e.target.value)}
                placeholder="Enter your Groq API Key"
                className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2 text-sm focus:outline-none focus:border-gray-600"
              />
            </div>
            <div className="flex items-center mb-3">
              <input
                type="checkbox"
                id="useAiToggle"
                checked={useAiForQuestions}
                onChange={(e) => setUseAiForQuestions(e.target.checked)}
                className="mr-2"
              />
              <label htmlFor="useAiToggle" className="text-sm">Enable AI Question Generation</label>
            </div>
            <div className="grid grid-cols-3 gap-2 mb-3">
              {['easy', 'medium', 'hard'].map((level) => (
                <button
                  key={level}
                  onClick={() => setAiDifficulty(level)}
                  className={`px-3 py-2 rounded-lg transition-colors text-sm ${
                    aiDifficulty === level ? 'bg-blue-600 text-white' : 'bg-gray-800 hover:bg-gray-700'
                  }`}
                >
                  {level.charAt(0).toUpperCase() + level.slice(1)}
                </button>
              ))}
            </div>
            <label className="block text-sm text-gray-400 mb-2 mt-3">Number of Questions</label>
            <input
              type="number"
              value={numQuestions}
              onChange={(e) => {
                 const val = parseInt(e.target.value);
                 if (!isNaN(val) && val >= 1 && val <= 10) { // Set reasonable limits
                     setNumQuestions(val);
                 }
              }}
              min="1"
              max="10"
              className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2 text-sm focus:outline-none focus:border-gray-600"
            />
          </div>
          {/* ----------------------------- */}

          <div className="mb-6">
            <label className="block text-sm text-gray-400 mb-3">Reading Speed (WPM)</label>
            <div className="grid grid-cols-3 gap-2 mb-3">
              {[300, 500, 700, 900, 1200, 1500].map((speed) => (
                <button
                  key={speed}
                  onClick={() => handleWpmChange(speed)}
                  className={`px-3 py-2 rounded-lg transition-colors text-sm ${
                    wpm === speed ? 'bg-red-600 text-white' : 'bg-gray-800 hover:bg-gray-700'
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
          <div className="text-xs text-gray-500 space-y-1">
            <div>Space: Play/Pause</div>
            <div>R: Reset</div>
            <div>Esc: Stop</div>
          </div>
        </div>
      </div>

      {/* Question Modal */}
      {showQuestionModal && (
        <div className="absolute inset-0 bg-black bg-opacity-95 flex items-center justify-center z-50 p-6">
          <div className="max-w-2xl w-full">
            <h2 className="text-2xl font-bold text-red-500 mb-6">Question</h2>
            <p className="text-xl text-white mb-6">{sections[currentSectionIndex + 1]?.content}</p>
            <textarea
              value={currentAnswer}
              onChange={(e) => setCurrentAnswer(e.target.value)}
              placeholder="Type your answer here..."
              className="w-full h-40 bg-gray-900 border border-gray-700 rounded-lg p-4 text-white resize-none focus:outline-none focus:border-red-500 mb-4"
              autoFocus
            />
            <button
              onClick={handleAnswerSubmit}
              className="w-full px-6 py-3 bg-red-600 hover:bg-red-700 rounded-lg transition-colors font-semibold"
            >
              Submit & Continue
            </button>
          </div>
        </div>
      )}

      {/* Results Modal */}
      {showResults && (
        <div className="absolute inset-0 bg-black bg-opacity-95 flex items-center justify-center z-50 p-6 overflow-y-auto">
          <div className="max-w-3xl w-full py-8">
            <h2 className="text-3xl font-bold text-red-500 mb-8">Session Complete!</h2>
            <div className="space-y-6">
              {qaHistory.map((qa, idx) => (
                <div key={idx} className="bg-gray-900 rounded-lg p-6">
                  <p className="text-lg font-semibold text-white mb-3">Q{idx + 1}: {qa.question}</p>
                  <p className="text-gray-300">Your answer: {qa.answer || '(No answer provided)'}</p>
                </div>
              ))}
            </div>
            <button
              onClick={() => {
                setShowResults(false);
                setCurrentSectionIndex(0);
                setSectionComplete(false);
                setQaHistory([]);
                if (sections.length > 0) {
                  const firstText = sections.find((s) => s.type === 'text');
                  if (firstText) {
                    const wordsArray = firstText.content.split(/\s+/).filter((w) => w.length > 0);
                    setWords(wordsArray);
                    setCurrentIndex(0);
                  }
                }
              }}
              className="w-full mt-8 px-6 py-3 bg-gray-800 hover:bg-gray-700 rounded-lg transition-colors font-semibold"
            >
              Start New Session
            </button>
          </div>
        </div>
      )}

      {/* Main Reading Area */}
      <div className="w-full h-full flex items-center justify-center relative">
        <div
          className="absolute left-1/2 w-px bg-gray-600"
          style={{ height: '180px', top: 'calc(50% - 280px)', transform: 'translateX(-0.5px)' }}
        />
        <div
          className="absolute left-1/2 w-px bg-gray-600"
          style={{ height: '180px', top: 'calc(50% + 100px)', transform: 'translateX(-0.5px)' }}
        />
        <div className="text-center px-4">
          {countdown > 0 ? (
            <div className="text-4xl sm:text-5xl md:text-6xl font-bold text-red-500">Get Ready</div>
          ) : currentWord ? (
            <div className="text-4xl sm:text-5xl md:text-6xl lg:text-7xl font-mono tracking-wider inline-flex items-center">
              <span
                className="text-white text-right overflow-hidden"
                style={{ minWidth: '40vw', maxWidth: '40vw', display: 'inline-block' }}
              >
                {currentWord.before}
              </span>
              <span className="text-red-500 mx-0 flex-shrink-0">{currentWord.orp}</span>
              <span
                className="text-white text-left overflow-hidden"
                style={{ minWidth: '40vw', maxWidth: '40vw', display: 'inline-block' }}
              >
                {currentWord.after}
              </span>
            </div>
          ) : (
            <div className="text-lg sm:text-xl text-gray-600 px-4">Press menu to upload or paste text</div>
          )}
        </div>
        {/* Continue Button */}
        {sectionComplete && sections.length > 0 && !showQuestionModal && !showResults && (
          <div className="absolute bottom-20">
            <button
              onClick={handleContinue}
              className="px-8 py-4 bg-red-600 hover:bg-red-700 rounded-lg font-semibold text-lg shadow-lg animate-pulse"
            >
              {currentSectionIndex >= sections.length - 1
                ? 'View Results'
                : sections[currentSectionIndex + 1]?.type === 'question'
                ? 'Show Question'
                : 'Continue Reading'}
            </button>
          </div>
        )}
      </div>
      {words.length > 0 && !showQuestionModal && !showResults && (
        <div className="fixed bottom-3 right-3 text-xs text-gray-700 opacity-30">
          {currentIndex + 1}/{words.length}
        </div>
      )}
    </div>
  );
}
