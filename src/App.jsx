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
  
  // AI Question Generation
  const [groqApiKey, setGroqApiKey] = useState('');
  const [difficulty, setDifficulty] = useState('medium');
  const [questionMode, setQuestionMode] = useState('chunked');
  const [isGenerating, setIsGenerating] = useState(false);
  
  // Pause multipliers
  const [commaMultiplier, setCommaMultiplier] = useState(1.5);
  const [periodMultiplier, setPeriodMultiplier] = useState(4);
  
  // Q&A feature
  const [sections, setSections] = useState([]);
  const [currentSectionIndex, setCurrentSectionIndex] = useState(0);
  const [showQuestionModal, setShowQuestionModal] = useState(false);
  const [currentAnswer, setCurrentAnswer] = useState('');
  const [qaHistory, setQaHistory] = useState([]);
  const [showResults, setShowResults] = useState(false);
  const [sectionComplete, setSectionComplete] = useState(false);
  const [gradedResults, setGradedResults] = useState(null);
  const [isGrading, setIsGrading] = useState(false);
  
  const intervalRef = useRef(null);
  const fileInputRef = useRef(null);
  const countdownRef = useRef(null);

  // Load API key from localStorage on mount
  useEffect(() => {
    const savedKey = localStorage.getItem('groqApiKey');
    if (savedKey) setGroqApiKey(savedKey);
  }, []);

  // Save API key to localStorage
  const saveApiKey = (key) => {
    setGroqApiKey(key);
    localStorage.setItem('groqApiKey', key);
  };

  const delay = (60 / wpm) * 1000;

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

  // Parse structured text
  const parseStructuredText = (content) => {
    // Normalize the format - ensure markers are on their own lines
    const normalized = content
      .replace(/===TEXT===/g, '\n===TEXT===\n')
      .replace(/===QUESTION===/g, '\n===QUESTION===\n')
      .replace(/===END===/g, '\n===END===\n')
      .replace(/\n\n+/g, '\n'); // Remove extra blank lines
    
    const lines = normalized.split('\n');
    const parsed = [];
    let currentSection = { type: null, content: '' };
    let insideSection = false;
    
    lines.forEach(line => {
      const trimmed = line.trim();
      
      if (trimmed === '===TEXT===') {
        if (currentSection.type && currentSection.content.trim()) {
          parsed.push({ ...currentSection, content: currentSection.content.trim() });
        }
        currentSection = { type: 'text', content: '' };
        insideSection = true;
      } else if (trimmed === '===QUESTION===') {
        if (currentSection.type && currentSection.content.trim()) {
          parsed.push({ ...currentSection, content: currentSection.content.trim() });
        }
        currentSection = { type: 'question', content: '' };
        insideSection = true;
      } else if (trimmed === '===END===') {
        if (currentSection.type && currentSection.content.trim()) {
          parsed.push({ ...currentSection, content: currentSection.content.trim() });
        }
        insideSection = false;
      } else if (trimmed && insideSection) {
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
        displayTime = delay * commaMultiplier;
      } else if (endsWithPeriod) {
        displayTime = delay * periodMultiplier;
      }
      
      intervalRef.current = setTimeout(() => {
        setCurrentIndex(prev => prev + 1);
      }, displayTime);
    }

    return () => {
      if (intervalRef.current) clearTimeout(intervalRef.current);
    };
  }, [isPlaying, words.length, delay, countdown, currentIndex, commaMultiplier, periodMultiplier]);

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
      alert(`Error: ${error.message}`);
    } finally {
      setIsLoading(false);
      setLoadingProgress('');
      setMenuOpen(false);
    }
  };

  const processText = (content) => {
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
    setSectionComplete(false);
    setQaHistory([]);
  };

  const handlePaste = (e) => {
    processText(e.target.value);
  };

  const generateQuestions = async () => {
    if (!text.trim()) {
      alert('Please paste some text first!');
      return;
    }

    if (!groqApiKey) {
      alert('Please enter your Groq API key in the settings below!');
      return;
    }

    setIsGenerating(true);
    
    try {
      const difficultyPrompts = {
        easy: 'Create simple recall questions that test if the reader remembers basic facts and details.',
        medium: 'Create understanding questions that test comprehension of main ideas and relationships between concepts.',
        hard: 'Create analytical questions that require inference, critical thinking, and connecting ideas beyond what is explicitly stated.'
      };

      const modePrompts = {
        chunked: `Break the text into logical, coherent sections based on natural topic shifts, paragraph breaks, or conceptual divisions. Each section should be self-contained and keep related ideas together.

For each section:
1. Identify where one topic/idea ends and another begins
2. Generate 1-3 questions appropriate for that section's content (more complex sections can have more questions)
3. Format as: ===TEXT=== [section] ===QUESTION=== [Q1] ===QUESTION=== [Q2] etc.

Make sure sections are meaningful chunks that make sense to read and comprehend as units.`,
        
        end: `Read the entire text and generate 3-5 comprehensive questions that test overall understanding.

Format as:
===TEXT===
[entire text]
===QUESTION===
[Q1]
===QUESTION===
[Q2]
etc.`
      };

      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${groqApiKey}`
        },
        body: JSON.stringify({
          model: 'llama-3.3-70b-versatile',
          messages: [{
            role: 'user',
            content: `You are creating comprehension questions for a speed reading app.

Text to analyze:
${text}

Difficulty level: ${difficulty}
${difficultyPrompts[difficulty]}

Question Mode: ${questionMode}
${modePrompts[questionMode]}

IMPORTANT: 
- End your response with ===END===
- Use ONLY the markers: ===TEXT===, ===QUESTION===, ===END===
- Do not add any extra commentary or explanations
- Questions should be specific and answerable from the text`
          }],
          temperature: 0.7,
          max_tokens: 3000
        })
      });

      if (!response.ok) {
        throw new Error('Failed to generate questions. Check your API key.');
      }

      const data = await response.json();
      const generatedText = data.choices[0].message.content;
      
      processText(generatedText);
      alert('Questions generated! Click Play to start.');
      
    } catch (error) {
      console.error('Generation error:', error);
      alert(`Error: ${error.message}`);
    } finally {
      setIsGenerating(false);
    }
  };

  const gradeAnswers = async () => {
    if (!groqApiKey) {
      // If no API key, show results without grading
      setShowResults(true);
      return;
    }

    setIsGrading(true);
    setShowResults(true);

    try {
      const qaText = qaHistory.map((qa, idx) => 
        `Question ${idx + 1}: ${qa.question}\nUser's Answer: ${qa.answer || '(No answer provided)'}`
      ).join('\n\n');

      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${groqApiKey}`
        },
        body: JSON.stringify({
          model: 'llama-3.3-70b-versatile',
          messages: [{
            role: 'user',
            content: `You are grading comprehension test answers. For each answer, determine if it's correct, partially correct, or incorrect based on the original text. Be lenient - accept answers that capture the main idea even if not word-for-word.

Original Text:
${text}

Questions and Answers:
${qaText}

For each question, provide:
1. Status: "correct", "partial", or "incorrect"
2. The correct/complete answer
3. Brief feedback (one sentence)

Respond in JSON format:
{
  "grades": [
    {
      "questionNumber": 1,
      "status": "correct/partial/incorrect",
      "correctAnswer": "...",
      "feedback": "..."
    }
  ],
  "summary": {
    "correct": X,
    "total": Y,
    "strengths": "...",
    "weaknesses": "..."
  }
}

Be encouraging in feedback!`
          }],
          temperature: 0.3,
          max_tokens: 2000
        })
      });

      if (!response.ok) {
        throw new Error('Failed to grade answers');
      }

      const data = await response.json();
      let gradingText = data.choices[0].message.content;
      
      // Clean up potential markdown formatting
      gradingText = gradingText.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
      
      const grading = JSON.parse(gradingText);
      setGradedResults(grading);
      
    } catch (error) {
      console.error('Grading error:', error);
      // Show results anyway without grading
      setGradedResults(null);
    } finally {
      setIsGrading(false);
    }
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
            clearInterval(countdownRef.current);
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
    if (currentSectionIndex >= sections.length - 1) {
      if (qaHistory.length > 0) {
        gradeAnswers();
      }
      return;
    }

    const nextSection = sections[currentSectionIndex + 1];
    
    if (nextSection.type === 'question') {
      setShowQuestionModal(true);
    } else {
      const wordsArray = nextSection.content.split(/\s+/).filter(w => w.length > 0);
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
              clearInterval(countdownRef.current);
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
      setQaHistory([...qaHistory, { 
        question: currentQuestion.content, 
        answer: currentAnswer 
      }]);
    }
    setCurrentAnswer('');
    setShowQuestionModal(false);
    setCurrentSectionIndex(currentSectionIndex + 1);
    setSectionComplete(true);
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

  useEffect(() => {
    const handleKeyPress = (e) => {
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
      <button
        onClick={() => setMenuOpen(!menuOpen)}
        className="fixed top-4 left-4 z-50 p-3 bg-gray-900 bg-opacity-80 hover:bg-opacity-100 rounded-lg transition-all"
      >
        {menuOpen ? <X size={24} /> : <Menu size={24} />}
      </button>

      <div className={`fixed top-0 left-0 h-full w-80 bg-gray-900 z-40 transform transition-transform duration-300 ease-in-out overflow-y-auto ${menuOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="p-6 pt-20">
          <h2 className="text-xl font-bold mb-6">RSVP Speed Reader</h2>
          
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

With AI: Just paste text, set difficulty, and click 'Generate Questions'

Manual format:
===TEXT===
Your text...
===QUESTION===
Question?
===TEXT===
More text...
===END==="
            className="w-full h-40 bg-gray-800 border border-gray-700 rounded-lg p-4 text-sm resize-none focus:outline-none focus:border-gray-600 mb-4"
          />

          <div className="mb-6 p-4 bg-gray-800 rounded-lg border border-gray-700">
            <h3 className="text-sm font-semibold text-gray-300 mb-3">AI Question Generator</h3>
            
            <input
              type="password"
              value={groqApiKey}
              onChange={(e) => saveApiKey(e.target.value)}
              placeholder="Groq API Key (get free at console.groq.com)"
              className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-red-500 mb-3"
            />
            
            <div className="mb-3">
              <label className="block text-xs text-gray-400 mb-2">Question Mode</label>
              <div className="grid grid-cols-2 gap-2 mb-3">
                <button
                  onClick={() => setQuestionMode('chunked')}
                  className={`px-3 py-2 rounded-lg text-sm transition-colors ${
                    questionMode === 'chunked' ? 'bg-red-600 text-white' : 'bg-gray-900 hover:bg-gray-700'
                  }`}
                >
                  Chunked
                </button>
                <button
                  onClick={() => setQuestionMode('end')}
                  className={`px-3 py-2 rounded-lg text-sm transition-colors ${
                    questionMode === 'end' ? 'bg-red-600 text-white' : 'bg-gray-900 hover:bg-gray-700'
                  }`}
                >
                  All at End
                </button>
              </div>
            </div>
            
            <div className="mb-3">
              <label className="block text-xs text-gray-400 mb-2">Difficulty</label>
              <div className="grid grid-cols-3 gap-2">
                {['easy', 'medium', 'hard'].map((level) => (
                  <button
                    key={level}
                    onClick={() => setDifficulty(level)}
                    className={`px-3 py-2 rounded-lg text-sm capitalize transition-colors ${
                      difficulty === level ? 'bg-red-600 text-white' : 'bg-gray-900 hover:bg-gray-700'
                    }`}
                  >
                    {level}
                  </button>
                ))}
              </div>
            </div>

            <button
              onClick={generateQuestions}
              disabled={isGenerating || !text.trim()}
              className="w-full px-4 py-2 bg-red-600 hover:bg-red-700 disabled:bg-gray-700 disabled:cursor-not-allowed rounded-lg text-sm font-semibold transition-colors"
            >
              {isGenerating ? 'Generating...' : 'Generate Questions'}
            </button>
            
            <p className="text-xs text-gray-500 mt-2">
              Get free API key: <a href="https://console.groq.com" target="_blank" rel="noopener noreferrer" className="text-red-400 hover:underline">console.groq.com</a>
            </p>
          </div>

          <div className="mb-6 p-4 bg-gray-800 rounded-lg border border-gray-700">
            <h3 className="text-sm font-semibold text-gray-300 mb-3">Pause Settings</h3>
            
            <div className="mb-4">
              <label className="block text-xs text-gray-400 mb-2">
                Comma Pause: {commaMultiplier.toFixed(1)}x
              </label>
              <input
                type="range"
                min="1"
                max="3"
                step="0.1"
                value={commaMultiplier}
                onChange={(e) => setCommaMultiplier(parseFloat(e.target.value))}
                className="w-full"
              />
            </div>
            
            <div>
              <label className="block text-xs text-gray-400 mb-2">
                Period Pause: {periodMultiplier.toFixed(1)}x
              </label>
              <input
                type="range"
                min="2"
                max="6"
                step="0.5"
                value={periodMultiplier}
                onChange={(e) => setPeriodMultiplier(parseFloat(e.target.value))}
                className="w-full"
              />
            </div>
          </div>

          <div className="mb-6">
            <label className="block text-sm text-gray-400 mb-3">Reading Speed (WPM)</label>
            <div className="grid grid-cols-3 gap-2 mb-3">
              {[300, 500, 700, 900, 1200, 1500].map((speed) => (
                <button
                  key={speed}
                  onClick={() => handleWpmChange(speed)}
                  className={`px-3 py-2 rounded-lg transition-colors text-sm ${wpm === speed ? 'bg-red-600 text-white' : 'bg-gray-800 hover:bg-gray-700'}`}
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

      {showResults && (
        <div className="fixed inset-0 bg-black bg-opacity-95 z-50 flex flex-col">
          {/* Fixed Header */}
          <div className="flex-shrink-0 p-6 border-b border-gray-800">
            <h2 className="text-3xl font-bold text-red-500">
              {isGrading ? 'Grading Your Answers...' : 'Session Complete!'}
            </h2>
            {gradedResults && (
              <div className="mt-4 text-lg">
                <span className="text-green-500 font-semibold">
                  Score: {gradedResults.summary.correct}/{gradedResults.summary.total}
                </span>
                <span className="text-gray-400 ml-2">
                  ({Math.round((gradedResults.summary.correct / gradedResults.summary.total) * 100)}%)
                </span>
              </div>
            )}
          </div>
          
          {/* Scrollable Content */}
          <div className="flex-1 overflow-y-auto p-6">
            <div className="max-w-3xl mx-auto space-y-6">
              {isGrading ? (
                <div className="text-center text-gray-400 py-8">
                  <div className="animate-pulse">Analyzing your answers with AI...</div>
                </div>
              ) : gradedResults ? (
                <>
                  {/* Summary */}
                  <div className="bg-gray-900 rounded-lg p-6 border-2 border-gray-700">
                    <h3 className="text-xl font-bold text-white mb-4">Performance Summary</h3>
                    <div className="space-y-2 text-gray-300">
                      <p><span className="font-semibold text-green-400">Strengths:</span> {gradedResults.summary.strengths}</p>
                      <p><span className="font-semibold text-yellow-400">Areas to improve:</span> {gradedResults.summary.weaknesses}</p>
                    </div>
                  </div>

                  {/* Graded Answers */}
                  {qaHistory.map((qa, idx) => {
                    const grade = gradedResults.grades[idx];
                    const statusColors = {
                      correct: 'border-green-500 bg-green-950',
                      partial: 'border-yellow-500 bg-yellow-950',
                      incorrect: 'border-red-500 bg-red-950'
                    };
                    const statusIcons = {
                      correct: '✓',
                      partial: '⚠',
                      incorrect: '✗'
                    };
                    const statusLabels = {
                      correct: 'Correct',
                      partial: 'Partially Correct',
                      incorrect: 'Incorrect'
                    };

                    return (
                      <div key={idx} className={`rounded-lg p-6 border-2 ${statusColors[grade?.status] || 'border-gray-700 bg-gray-900'}`}>
                        <div className="flex items-start justify-between mb-3">
                          <p className="text-lg font-semibold text-white">Q{idx + 1}: {qa.question}</p>
                          {grade && (
                            <span className={`text-2xl ${grade.status === 'correct' ? 'text-green-400' : grade.status === 'partial' ? 'text-yellow-400' : 'text-red-400'}`}>
                              {statusIcons[grade.status]}
                            </span>
                          )}
                        </div>
                        
                        <div className="space-y-3">
                          <div>
                            <p className="text-sm text-gray-400 mb-1">Your answer:</p>
                            <p className="text-gray-200">{qa.answer || '(No answer provided)'}</p>
                          </div>
                          
                          {grade && (
                            <>
                              <div>
                                <p className="text-sm text-gray-400 mb-1">Correct answer:</p>
                                <p className="text-gray-200">{grade.correctAnswer}</p>
                              </div>
                              
                              <div className="pt-2 border-t border-gray-700">
                                <p className="text-sm font-semibold text-gray-300 mb-1">
                                  {statusLabels[grade.status]}
                                </p>
                                <p className="text-sm text-gray-400">{grade.feedback}</p>
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </>
              ) : (
                // Fallback if no grading
                qaHistory.map((qa, idx) => (
                  <div key={idx} className="bg-gray-900 rounded-lg p-6">
                    <p className="text-lg font-semibold text-white mb-3">Q{idx + 1}: {qa.question}</p>
                    <p className="text-gray-300">Your answer: {qa.answer || '(No answer provided)'}</p>
                  </div>
                ))
              )}
            </div>
          </div>
          
          {/* Fixed Footer Button */}
          <div className="flex-shrink-0 p-6 border-t border-gray-800">
            <button
              onClick={() => {
                setShowResults(false);
                setGradedResults(null);
                setCurrentSectionIndex(0);
                setSectionComplete(false);
                setQaHistory([]);
                if (sections.length > 0) {
                  const firstText = sections.find(s => s.type === 'text');
                  if (firstText) {
                    const wordsArray = firstText.content.split(/\s+/).filter(w => w.length > 0);
                    setWords(wordsArray);
                    setCurrentIndex(0);
                  }
                }
              }}
              disabled={isGrading}
              className="w-full max-w-3xl mx-auto block px-6 py-3 bg-gray-800 hover:bg-gray-700 disabled:bg-gray-700 disabled:cursor-not-allowed rounded-lg transition-colors font-semibold"
            >
              Start New Session
            </button>
          </div>
        </div>
      )}

      <div className="w-full h-full flex items-center justify-center relative">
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

        {sectionComplete && sections.length > 0 && !showQuestionModal && !showResults && (
          <div className="absolute bottom-20">
            <button
              onClick={handleContinue}
              className="px-8 py-4 bg-red-600 hover:bg-red-700 rounded-lg font-semibold text-lg shadow-lg animate-pulse"
            >
              {currentSectionIndex >= sections.length - 1 ? 
                'View Results' 
                : (sections[currentSectionIndex + 1]?.type === 'question' ? 'Show Question' : 'Continue Reading')}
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
