'use client';

import { useState, useRef } from "react";
import Papa from "papaparse";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Mic, Send, Upload, FileSpreadsheet, BarChart3, Database, FileText, Info, Loader2, Square, Download, Moon, Sun, Calculator } from "lucide-react";
import { useEffect } from "react";
import { useTheme } from "next-themes";
import { BarChart, Bar, LineChart, Line, PieChart, Pie, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from "recharts";

type Message = {
  id: string;
  role: "user" | "system";
  text: string;
  status?: "processing" | "done" | "error";
};

export default function Home() {
  const [csvData, setCsvData] = useState<any[]>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [columnTypes, setColumnTypes] = useState<Record<string, string>>({});
  const [fileName, setFileName] = useState<string>("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Transcription State
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [queryText, setQueryText] = useState("");
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<BlobPart[]>([]);

  // Query Execution State
  const [activeTab, setActiveTab] = useState("original");
  const [resultsData, setResultsData] = useState<any[]>([]);
  const [activeQuery, setActiveQuery] = useState("");
  const [generatedSql, setGeneratedSql] = useState("");
  const [chartConfig, setChartConfig] = useState<{ type: string, xAxis: string, yAxis: string } | null>(null);
  const [isQuerying, setIsQuerying] = useState(false);
  const [healthScore, setHealthScore] = useState<{ score: number, details: string } | null>(null);
  const [histogramCol, setHistogramCol] = useState<string | null>(null);
  const [histogramData, setHistogramData] = useState<any[]>([]);

  // Chat History
  const [messages, setMessages] = useState<Message[]>([
    { id: "init-0", role: "system", text: "VQL ready. Upload a CSV dataset, then ask questions in natural language or via voice.", status: "done" }
  ]);
  const [mounted, setMounted] = useState(false);
  const { theme, setTheme } = useTheme();

  useEffect(() => { setMounted(true); }, []);

  // Automatically load AlaSQL securely into window bypassing internal Next.js bundlers
  useEffect(() => {
    if (typeof window !== "undefined" && !(window as any).alasql) {
      if (!document.getElementById("alasql-script")) {
        console.log("Injecting AlaSQL script...");
        const script = document.createElement("script");
        script.id = "alasql-script";
        script.src = "https://cdn.jsdelivr.net/npm/alasql@4";
        script.async = true;
        script.onload = () => console.log("AlaSQL successfully mounted to window!");
        script.onerror = () => console.error("Failed to load AlaSQL script.");
        document.body.appendChild(script);
      }
    }
  }, []);

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      setFileName(file.name);
      Papa.parse(file, {
        header: true,
        skipEmptyLines: true,
        complete: (results) => {
          if (results.data.length > 0) {
            const parsedHeaders = Object.keys(results.data[0] as object);
            setHeaders(parsedHeaders);
            setCsvData(results.data);

            // Infer types based on first 50 rows
            const types: Record<string, string> = {};
            parsedHeaders.forEach(header => {
              let type = "Text";
              for (let i = 0; i < Math.min(results.data.length, 50); i++) {
                const val = (results.data[i] as any)[header];
                if (val !== undefined && val !== null && val !== "") {
                  if (!isNaN(Number(val))) {
                    type = "Number";
                  } else if (!isNaN(Date.parse(val)) && String(val).length > 8) {
                    type = "Date";
                  } else if (String(val).toLowerCase() === "true" || String(val).toLowerCase() === "false") {
                    type = "Boolean";
                  } else {
                    type = "Text";
                    break;
                  }
                }
              }
              types[header] = type;
            });
            setColumnTypes(types);

            // Calculate Health Score
            const score = calculateHealthScore(results.data, parsedHeaders);
            setHealthScore(score);
          } else {
            setHeaders([]);
            setCsvData([]);
            setColumnTypes({});
            setHealthScore(null);
          }
        },
      });
    }
  };

  const calculateHealthScore = (data: any[], headers: string[]) => {
    if (data.length === 0) return { score: 0, details: "No data" };

    let totalCells = data.length * headers.length;
    let nullCells = 0;
    const rowStrings = new Set();
    let duplicateRows = 0;

    data.forEach(row => {
      const rowStr = JSON.stringify(row);
      if (rowStrings.has(rowStr)) {
        duplicateRows++;
      }
      rowStrings.add(rowStr);

      headers.forEach(h => {
        const val = row[h];
        if (val === null || val === undefined || String(val).trim() === '') {
          nullCells++;
        }
      });
    });

    const nullPct = (nullCells / totalCells) * 100;
    const dupePct = (duplicateRows / data.length) * 100;
    const finalScore = Math.max(0, Math.round(100 - nullPct - dupePct));

    return {
      score: finalScore,
      details: `${nullPct.toFixed(1)}% nulls, ${dupePct.toFixed(1)}% duplicates`
    };
  };

  const computeHistogram = (col: string) => {
    if (csvData.length === 0) return;
    const type = columnTypes[col];
    let data: any[] = [];

    if (type === "Number") {
      const values = csvData.map(r => Number(r[col])).filter(v => !isNaN(v));
      if (values.length > 0) {
        const min = Math.min(...values);
        const max = Math.max(...values);
        const range = max - min;
        const binCount = 10;
        const binWidth = range / binCount;
        
        const bins = Array.from({ length: binCount }, (_, i) => ({
          label: `${(min + i * binWidth).toFixed(1)}-${(min + (i + 1) * binWidth).toFixed(1)}`,
          count: 0
        }));

        values.forEach(v => {
          const binIdx = Math.min(Math.floor((v - min) / binWidth), binCount - 1);
          if (binIdx >= 0) bins[binIdx].count++;
        });
        data = bins;
      }
    } else {
      const counts: Record<string, number> = {};
      csvData.forEach(r => {
        const val = String(r[col] || "null");
        counts[val] = (counts[val] || 0) + 1;
      });
      data = Object.entries(counts)
        .map(([label, count]) => ({ label, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 10);
    }
    setHistogramData(data);
    setHistogramCol(col);
  };

  const computeCorrelations = () => {
    const numericCols = headers.filter(h => columnTypes[h] === "Number");
    if (numericCols.length < 2) return null;

    const matrix: any[] = [];
    numericCols.forEach((colA, i) => {
      const row: Record<string, number | string> = { row: colA };
      numericCols.forEach(colB => {
        const valsA = csvData.map(r => Number(r[colA])).filter(v => !isNaN(v));
        const valsB = csvData.map(r => Number(r[colB])).filter(v => !isNaN(v));
        
        // Pearson correlation
        const n = Math.min(valsA.length, valsB.length);
        if (n < 2) {
          row[colB] = 0;
          return;
        }

        const sumA = valsA.slice(0, n).reduce((a, b) => a + b, 0);
        const sumB = valsB.slice(0, n).reduce((a, b) => a + b, 0);
        const sumAB = valsA.slice(0, n).reduce((acc, v, idx) => acc + v * valsB[idx], 0);
        const sumA2 = valsA.slice(0, n).reduce((a, b) => a + b * b, 0);
        const sumB2 = valsB.slice(0, n).reduce((a, b) => a + b * b, 0);

        const num = n * sumAB - sumA * sumB;
        const den = Math.sqrt((n * sumA2 - sumA * sumA) * (n * sumB2 - sumB * sumB));
        row[colB] = den === 0 ? 0 : Number((num / den).toFixed(2));
      });
      matrix.push(row);
    });
    return { matrix, cols: numericCols };
  };

  const triggerFileInput = () => {
    fileInputRef.current?.click();
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/wav' });
        await handleTranscription(audioBlob);
      };

      mediaRecorder.start();
      setIsRecording(true);
    } catch (error) {
      console.error("Error accessing microphone:", error);
      alert("Microphone access is required for voice queries.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  };

  const toggleRecording = () => {
    if (isRecording) {
      stopRecording();
    } else {
      startRecording();
    }
  };

  const handleTranscription = async (audioBlob: Blob) => {
    setIsTranscribing(true);
    try {
      const formData = new FormData();
      formData.append('file', audioBlob, 'audio.wav');

      const response = await fetch('/api/transcribe', {
        method: 'POST',
        body: formData,
      });

      const data = await response.json();
      if (response.ok && data.transcript) {
        setQueryText((prev) => prev ? prev + " " + data.transcript : data.transcript);
      } else {
        console.error("Transcription error:", data);
        alert(`Transcription failed: ${data.error || 'Unknown error'}`);
      }
    } catch (error) {
      console.error("Failed to fetch transcription:", error);
      alert("Failed to reach transcription API.");
    } finally {
      setIsTranscribing(false);
    }
  };

  const handleRunQuery = async () => {
    if (!queryText.trim()) return;
    if (csvData.length === 0) {
      alert("Please upload a CSV file first before running queries.");
      return;
    }

    const currentQuery = queryText.trim();
    setQueryText("");
    setIsQuerying(true);
    setActiveQuery(currentQuery);
    setGeneratedSql("");
    setChartConfig(null);
    setActiveTab("results");

    const userMsgId = Date.now().toString();
    const sysMsgId = (Date.now() + 1).toString();

    setMessages(prev => [
      ...prev,
      { id: userMsgId, role: "user", text: currentQuery },
      { id: sysMsgId, role: "system", text: "Translating natural language to SQL...", status: "processing" }
    ]);

    try {
      const schemaString = headers.map(h => `${h} (${columnTypes[h]})`);
      const response = await fetch('/api/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ schema: schemaString, query: currentQuery })
      });

      const data = await response.json();

      if (response.ok && data.sqlQuery) {
        setGeneratedSql(data.sqlQuery);
        setChartConfig(data.chartConfig || null);

        const alasqlGlobal = (window as any).alasql;
        if (!alasqlGlobal) {
          setMessages(prev => prev.map(msg => msg.id === sysMsgId ? { ...msg, text: "Error: Database engine not loaded. Refresh window.", status: "error" } : msg));
          setIsQuerying(false);
          return;
        }

        const res = alasqlGlobal(data.sqlQuery, [csvData]);
        setResultsData(res as any[]);

        setMessages(prev => prev.map(msg =>
          msg.id === sysMsgId
            ? { ...msg, text: `Query executed. ${res.length} rows returned. See results.out tab.`, status: "done" }
            : msg
        ));
      } else {
        console.error("API Error Response:", data);
        setMessages(prev => prev.map(msg =>
          msg.id === sysMsgId
            ? { ...msg, text: "Could not generate valid SQL. Try rephrasing your query.", status: "error" }
            : msg
        ));
      }
    } catch (e) {
      console.error("Query Execution Error:", e);
      setMessages(prev => prev.map(msg =>
        msg.id === sysMsgId
          ? { ...msg, text: "Execution error. Schema may not match query semantics.", status: "error" }
          : msg
      ));
    } finally {
      setIsQuerying(false);
    }
  };

  const exportToCSV = () => {
    if (resultsData.length === 0) return;
    const csv = Papa.unparse(resultsData);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.setAttribute("href", url);
    link.setAttribute("download", `vql_export_${Date.now()}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const cleanDataset = () => {
    if (csvData.length === 0) return;
    const before = csvData.length;
    const cleaned = csvData.filter(row =>
      headers.every(h => {
        const val = row[h];
        return val !== null && val !== undefined && String(val).trim() !== '';
      })
    );
    const removed = before - cleaned.length;
    setCsvData(cleaned);
    setResultsData([]);
    setActiveQuery("");
    setGeneratedSql("");
    setChartConfig(null);
    setMessages(prev => [
      ...prev,
      {
        id: Date.now().toString(),
        role: "system",
        text: removed > 0
          ? `Dataset cleaned. Removed ${removed} row${removed > 1 ? 's' : ''} with null/empty values. ${cleaned.length} rows remain.`
          : `Dataset already clean — no null or empty rows found. ${cleaned.length} rows intact.`,
        status: "done"
      }
    ]);
  };

  // KPI computation for results table
  const numericResultsCols = resultsData.length > 0
    ? Object.keys(resultsData[0]).filter(k => typeof resultsData[0][k] === 'number')
    : [];
  const kpiData = numericResultsCols.slice(0, 3).map(col => {
    const sum = resultsData.reduce((acc, row) => acc + (Number(row[col]) || 0), 0);
    const avg = resultsData.length > 0 ? sum / resultsData.length : 0;
    return { col, sum, avg };
  });

  return (
    <div className="flex h-screen w-full font-mono overflow-hidden" style={{ background: '#0d1117' }}>
      {/* Left Panel */}
      <div className="w-1/3 shrink-0 min-w-[350px] max-w-[450px] flex flex-col z-10" style={{ background: '#161b22', borderRight: '1px solid #30363d' }}>

        {/* Header */}
        <div className="p-4 shrink-0" style={{ background: '#0d1117', borderBottom: '1px solid #30363d' }}>
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-3">
              <div
                className="flex items-center justify-center font-bold text-lg select-none"
                style={{
                  width: 44, height: 44,
                  background: '#0d1117',
                  border: '1px solid #39d353',
                  color: '#39d353',
                  boxShadow: '0 0 12px rgba(57,211,83,0.35), inset 0 0 8px rgba(57,211,83,0.05)'
                }}
              >
                &gt;_
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-lg font-bold tracking-tight" style={{ color: '#39d353' }}>VoiceQuery</h1>
                  <span className="text-[10px] font-mono px-1.5 py-0.5" style={{ color: '#f0a500', border: '1px solid #f0a500', opacity: 0.8 }}>v1.0</span>
                </div>
                <p className="text-[11px] tracking-widest uppercase mt-0.5" style={{ color: '#8b949e' }}>// terminal edition</p>
              </div>
            </div>
            {mounted && (
              <button
                onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                className="flex items-center justify-center transition-colors"
                style={{ width: 34, height: 34, background: '#21262d', border: '1px solid #30363d', color: '#8b949e' }}
                title="Toggle Theme"
              >
                {theme === 'dark' ? <Sun size={15} strokeWidth={2} /> : <Moon size={15} strokeWidth={2} />}
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span style={{ color: '#39d353' }} className="text-xs select-none">//</span>
            <p className="text-[11px] tracking-wide" style={{ color: '#8b949e' }}>AI-Powered Data Analysis Engine</p>
          </div>
        </div>

        {/* Chat History */}
        <ScrollArea className="flex-1 px-3 min-h-0" style={{ background: 'rgba(13,17,23,0.5)' }}>
          <div className="flex flex-col gap-2.5 py-3">
            {messages.map((msg) => (
              <div key={msg.id} className={`flex gap-2 ${msg.role === "user" ? "justify-end items-end" : ""}`}>
                {msg.role === "system" && (
                  <div
                    className="flex items-center justify-center shrink-0 text-xs font-bold"
                    style={{ width: 26, height: 26, background: '#21262d', border: '1px solid #30363d', color: '#39d353' }}
                  >
                    {msg.status === "processing" ? (
                      <Loader2 size={12} className="animate-spin" />
                    ) : (
                      <span>&gt;</span>
                    )}
                  </div>
                )}
                <div
                  className="px-3 py-2 text-[13px] leading-relaxed max-w-[85%]"
                  style={
                    msg.role === "user"
                      ? { background: '#21262d', color: '#39d353', border: '1px solid rgba(57,211,83,0.35)', boxShadow: '0 0 6px rgba(57,211,83,0.08)' }
                      : msg.status === "error"
                        ? { background: 'rgba(248,81,73,0.08)', color: '#f85149', border: '1px solid rgba(248,81,73,0.25)' }
                        : { background: '#161b22', color: '#c9d1d9', border: '1px solid #30363d' }
                  }
                >
                  {msg.role === "system" && msg.status !== "error" && (
                    <span className="mr-1" style={{ color: '#39d353' }}>&gt;&gt; </span>
                  )}
                  {msg.role === "user" && (
                    <span className="mr-1" style={{ color: '#8b949e' }}>$ </span>
                  )}
                  {msg.text}
                </div>
              </div>
            ))}
          </div>
        </ScrollArea>

        {/* Input & Upload */}
        <div className="p-3 shrink-0" style={{ background: '#0d1117', borderTop: '1px solid #30363d' }}>
          <div className="flex flex-col gap-2">
            {/* Upload Area */}
            <div
              className="flex flex-col items-center justify-center p-3 cursor-pointer transition-all group"
              style={{ border: '1px dashed #30363d', background: 'transparent' }}
              onClick={triggerFileInput}
              onMouseEnter={e => {
                (e.currentTarget as HTMLDivElement).style.borderColor = '#39d353';
                (e.currentTarget as HTMLDivElement).style.background = 'rgba(57,211,83,0.03)';
              }}
              onMouseLeave={e => {
                (e.currentTarget as HTMLDivElement).style.borderColor = '#30363d';
                (e.currentTarget as HTMLDivElement).style.background = 'transparent';
              }}
            >
              <input type="file" accept=".csv" className="hidden" ref={fileInputRef} onChange={handleFileUpload} />
              <div
                className="flex items-center justify-center mb-2"
                style={{ width: 32, height: 32, background: '#21262d', border: '1px solid #30363d' }}
              >
                <Upload size={14} style={{ color: '#8b949e' }} />
              </div>
              <p className="text-xs font-bold text-center tracking-wide" style={{ color: '#c9d1d9' }}>
                {fileName ? fileName : "LOAD_DATASET.csv"}
              </p>
              <p className="text-[10px] text-center mt-0.5 tracking-widest uppercase" style={{ color: '#8b949e' }}>
                {fileName ? "// swap active source" : "// drag & drop or browse"}
              </p>
            </div>

            {/* Text Input */}
            <div
              className="relative flex items-center transition-all"
              style={{ background: '#0d1117', border: '1px solid #30363d' }}
              onFocusCapture={e => (e.currentTarget as HTMLDivElement).style.borderColor = '#39d353'}
              onBlurCapture={e => (e.currentTarget as HTMLDivElement).style.borderColor = '#30363d'}
            >
              <span className="absolute left-3 top-3 text-sm font-bold select-none" style={{ color: '#39d353' }}>$</span>
              <Textarea
                placeholder={isTranscribing ? "// transcribing voice input..." : "// type your query or use voice..."}
                className="min-h-[64px] resize-none pl-8 pr-28 pb-3 pt-3 border-0 focus-visible:ring-0 shadow-none bg-transparent text-[13px] font-mono"
                style={{ color: '#c9d1d9' }}
                rows={2}
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleRunQuery();
                  }
                }}
                disabled={isTranscribing || isQuerying}
              />
              <div className="absolute right-2 bottom-2.5 flex gap-1.5">
                <button
                  onClick={toggleRecording}
                  disabled={isTranscribing}
                  className="flex items-center justify-center transition-colors"
                  style={{
                    width: 32, height: 32,
                    background: isRecording ? 'rgba(248,81,73,0.1)' : '#21262d',
                    border: isRecording ? '1px solid rgba(248,81,73,0.5)' : '1px solid #30363d',
                    color: isRecording ? '#f85149' : '#8b949e'
                  }}
                >
                  {isTranscribing ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : isRecording ? (
                    <Square size={13} className="fill-current" />
                  ) : (
                    <Mic size={13} />
                  )}
                </button>
                <button
                  onClick={handleRunQuery}
                  disabled={isTranscribing || isQuerying || !queryText.trim()}
                  className="flex items-center justify-center font-bold transition-all disabled:opacity-30"
                  style={{
                    width: 32, height: 32,
                    background: '#39d353',
                    color: '#0d1117',
                    border: 'none',
                    boxShadow: '0 0 10px rgba(57,211,83,0.4)'
                  }}
                >
                  <Send size={13} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Panel */}
      <div className="flex-1 flex flex-col overflow-hidden min-w-0 p-3 z-0" style={{ background: '#0d1117' }}>
        <Tabs value={activeTab} onValueChange={setActiveTab} className="h-full w-full flex flex-col">

          {/* Tab Nav */}
          <div
            className="flex flex-col sm:flex-row sm:items-center justify-between shrink-0 p-1.5 mb-4"
            style={{ background: '#161b22', border: '1px solid #30363d' }}
          >
            <TabsList className="flex w-full justify-start h-auto bg-transparent gap-0 p-0 overflow-x-auto">
              {[
                { value: "original", icon: <FileSpreadsheet size={13} />, label: "data.csv" },
                { value: "summary", icon: <Info size={13} />, label: "schema.json" },
                { value: "results", icon: <FileText size={13} />, label: "results.out" },
                { value: "sql", icon: <Database size={13} />, label: "query.sql" },
                { value: "graphs", icon: <BarChart3 size={13} />, label: "viz.chart" },
                { value: "correlation", icon: <Calculator size={13} />, label: "corr.matrix" },
              ].map(tab => (
                <TabsTrigger
                  key={tab.value}
                  value={tab.value}
                  className="flex items-center gap-1.5 px-3 py-2 text-[12px] font-mono tracking-wide transition-all whitespace-nowrap rounded-none"
                  style={activeTab === tab.value ? {
                    background: '#0d1117',
                    color: '#39d353',
                    borderTop: '2px solid #39d353',
                    boxShadow: 'none'
                  } : {
                    background: 'transparent',
                    color: '#8b949e',
                    borderTop: '2px solid transparent'
                  }}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </TabsTrigger>
              ))}
            </TabsList>

            <div className="hidden sm:flex items-center gap-2 ml-2 pr-1">
              <button
                onClick={exportToCSV}
                disabled={resultsData.length === 0}
                className="flex items-center gap-1.5 px-3 text-[11px] font-mono tracking-wide transition-colors disabled:opacity-30"
                style={{ height: 32, background: 'transparent', border: '1px solid #30363d', color: '#8b949e' }}
                onMouseEnter={e => {
                  if (!resultsData.length) return;
                  (e.currentTarget as HTMLButtonElement).style.borderColor = '#39d353';
                  (e.currentTarget as HTMLButtonElement).style.color = '#39d353';
                }}
                onMouseLeave={e => {
                  (e.currentTarget as HTMLButtonElement).style.borderColor = '#30363d';
                  (e.currentTarget as HTMLButtonElement).style.color = '#8b949e';
                }}
              >
                <Download size={12} />
                export --csv
              </button>
            </div>
          </div>

          {/* Tab Contents */}
          <div className="flex-1 relative min-h-0">

            {/* Original Dataset Tab */}
            <TabsContent value="original" className="m-0 h-full absolute w-full inset-0">
              <div className="h-full flex flex-col overflow-hidden" style={{ background: '#161b22', border: '1px solid #30363d' }}>
                <div className="py-2 px-3 shrink-0 flex items-center justify-between" style={{ background: '#0d1117', borderBottom: '1px solid #30363d' }}>
                  <div>
                    <h3 className="text-sm font-bold tracking-wide flex items-center gap-2" style={{ color: '#39d353' }}>
                      <span style={{ color: '#8b949e' }}>//</span> dataset.viewer
                    </h3>
                    <p className="text-[11px] mt-0.5" style={{ color: '#8b949e' }}>
                      {csvData.length > 0 ? `→ ${csvData.length} records in memory` : "→ staging area empty"}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {healthScore && (
                      <div 
                        className="flex items-center gap-1.5 px-2 py-0.5 text-[10px] font-mono border"
                        style={{ 
                          color: healthScore.score >= 90 ? '#39d353' : healthScore.score >= 70 ? '#f0a500' : '#f85149',
                          borderColor: healthScore.score >= 90 ? 'rgba(57,211,83,0.3)' : healthScore.score >= 70 ? 'rgba(240,165,0,0.3)' : 'rgba(248,81,73,0.3)',
                          background: healthScore.score >= 90 ? 'rgba(57,211,83,0.05)' : healthScore.score >= 70 ? 'rgba(240,165,0,0.05)' : 'rgba(248,81,73,0.05)'
                        }}
                        title={healthScore.details}
                      >
                        <div className="size-1.5 rounded-full" style={{ background: healthScore.score >= 90 ? '#39d353' : healthScore.score >= 70 ? '#f0a500' : '#f85149' }} />
                        health: {healthScore.score}%
                      </div>
                    )}
                    {csvData.length > 0 && (
                    <button
                      onClick={cleanDataset}
                      className="flex items-center gap-1.5 text-[10px] font-mono tracking-widest uppercase transition-all px-2"
                      style={{ height: 26, background: 'transparent', border: '1px solid #30363d', color: '#8b949e' }}
                      onMouseEnter={e => {
                        (e.currentTarget as HTMLButtonElement).style.borderColor = '#f85149';
                        (e.currentTarget as HTMLButtonElement).style.color = '#f85149';
                        (e.currentTarget as HTMLButtonElement).style.background = 'rgba(248,81,73,0.05)';
                      }}
                      onMouseLeave={e => {
                        (e.currentTarget as HTMLButtonElement).style.borderColor = '#30363d';
                        (e.currentTarget as HTMLButtonElement).style.color = '#8b949e';
                        (e.currentTarget as HTMLButtonElement).style.background = 'transparent';
                      }}
                      title="Remove rows with null or empty values"
                    >
                      <span style={{ color: '#f85149' }}>✕</span>
                      clean --nulls
                    </button>
                  )}
                </div>
              </div>
              <div className="flex-1 overflow-auto">
                  <Table className="w-full">
                    <TableHeader style={{ background: '#0d1117', position: 'sticky', top: 0, zIndex: 10 }}>
                      <TableRow style={{ borderColor: '#30363d' }}>
                        {headers.length > 0 ? (
                          headers.map((h, i) => (
                            <TableHead 
                              key={i} 
                              className="whitespace-nowrap px-3 py-2 text-[11px] font-bold tracking-widest uppercase cursor-pointer hover:bg-white/5 transition-colors group" 
                              style={{ color: '#f0a500', borderRight: '1px solid #30363d' }}
                              onClick={() => computeHistogram(h)}
                            >
                              <div className="flex items-center gap-1.5">
                                {h}
                                <BarChart3 size={10} className="opacity-0 group-hover:opacity-100 transition-opacity" />
                              </div>
                            </TableHead>
                          ))
                        ) : (
                          <TableHead className="px-3 py-2 text-[11px]" style={{ color: '#8b949e' }}>-- no columns --</TableHead>
                        )}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {csvData.length > 0 ? (
                        csvData.map((row, i) => (
                          <TableRow key={i} className="transition-colors" style={{ borderColor: 'rgba(48,54,61,0.6)' }}
                            onMouseEnter={e => (e.currentTarget as HTMLTableRowElement).style.background = '#21262d'}
                            onMouseLeave={e => (e.currentTarget as HTMLTableRowElement).style.background = 'transparent'}
                          >
                            {headers.map((h, j) => (
                              <TableCell key={j} className="whitespace-nowrap px-3 py-2.5 text-[13px]" style={{ color: '#c9d1d9', borderRight: 'rgba(48,54,61,0.3)' }}>
                                {row[h]}
                              </TableCell>
                            ))}
                          </TableRow>
                        ))
                      ) : (
                        <TableRow style={{ borderColor: 'transparent' }}>
                          <TableCell colSpan={Math.max(headers.length, 1)} className="text-center h-64">
                            <div className="flex flex-col items-center justify-center gap-3">
                              <div className="flex items-center justify-center" style={{ width: 64, height: 64, background: '#0d1117', border: '1px solid #30363d' }}>
                                <FileSpreadsheet size={28} style={{ color: '#30363d' }} />
                              </div>
                              <p className="text-[13px]" style={{ color: '#8b949e' }}>// load a CSV to view data</p>
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
              </div>
            </TabsContent>

            {/* Schema Tab */}
            <TabsContent value="summary" className="m-0 h-full absolute w-full inset-0">
              <div className="h-full flex flex-col overflow-hidden" style={{ background: '#161b22', border: '1px solid #30363d' }}>
                <div className="py-2 px-3 shrink-0" style={{ background: '#0d1117', borderBottom: '1px solid #30363d' }}>
                  <h3 className="text-sm font-bold tracking-wide flex items-center gap-2" style={{ color: '#39d353' }}>
                    <span style={{ color: '#8b949e' }}>//</span> schema.inspector
                  </h3>
                  <p className="text-[11px] mt-0.5" style={{ color: '#8b949e' }}>→ statically-inferred type mapping</p>
                </div>
                <div className="flex-1 overflow-auto">
                  <Table className="w-full">
                    <TableHeader style={{ background: '#0d1117', position: 'sticky', top: 0, zIndex: 10 }}>
                      <TableRow style={{ borderColor: '#30363d' }}>
                        <TableHead className="w-[300px] px-3 py-2 text-[11px] font-bold tracking-widest uppercase" style={{ color: '#f0a500', borderRight: '1px solid #30363d' }}>field_name</TableHead>
                        <TableHead className="px-3 py-2 text-[11px] font-bold tracking-widest uppercase" style={{ color: '#f0a500', borderRight: '1px solid #30363d' }}>inferred_type</TableHead>
                        <TableHead className="px-3 py-2 text-[11px] font-bold tracking-widest uppercase" style={{ color: '#f0a500' }}>sample_value</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {headers.length > 0 ? (
                        headers.map((h, i) => (
                          <TableRow key={i} className="transition-colors" style={{ borderColor: 'rgba(48,54,61,0.6)' }}
                            onMouseEnter={e => (e.currentTarget as HTMLTableRowElement).style.background = '#21262d'}
                            onMouseLeave={e => (e.currentTarget as HTMLTableRowElement).style.background = 'transparent'}
                          >
                            <TableCell className="px-3 py-2 text-[13px]" style={{ color: '#c9d1d9', borderRight: '1px solid rgba(48,54,61,0.3)' }}>{h}</TableCell>
                            <TableCell className="px-3 py-2" style={{ borderRight: '1px solid rgba(48,54,61,0.3)' }}>
                              <span
                                className="inline-flex items-center px-2 py-0.5 text-[11px] font-bold tracking-widest uppercase"
                                style={{ color: '#39d353', border: '1px solid rgba(57,211,83,0.3)', background: 'rgba(57,211,83,0.05)' }}
                              >
                                {columnTypes[h] || "Text"}
                              </span>
                            </TableCell>
                            <TableCell className="px-3 py-2 text-[12px] truncate max-w-[300px]" style={{ color: '#8b949e', fontFamily: 'monospace' }}>
                              {csvData[0] ? String(csvData[0][h]) : "--"}
                            </TableCell>
                          </TableRow>
                        ))
                      ) : (
                        <TableRow style={{ borderColor: 'transparent' }}>
                          <TableCell colSpan={3} className="text-center h-64 text-[13px]" style={{ color: '#8b949e' }}>
                            // schema unavailable — load data first
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
              </div>
            </TabsContent>

            {/* Results Tab */}
            <TabsContent value="results" className="m-0 h-full absolute w-full inset-0">
              <div className="h-full flex flex-col overflow-hidden" style={{ background: '#161b22', border: '1px solid #30363d' }}>
                <div className="py-2 px-3 shrink-0" style={{ background: '#0d1117', borderBottom: '1px solid #30363d' }}>
                  <h3 className="text-sm font-bold tracking-wide flex items-center gap-2" style={{ color: '#39d353' }}>
                    <span style={{ color: '#8b949e' }}>//</span> results.engine
                  </h3>
                  <p className="text-[11px] mt-0.5" style={{ color: '#8b949e' }}>
                    {activeQuery ? `→ query: "${activeQuery}"` : "→ awaiting query input"}
                  </p>
                </div>
                <div className="flex-1 overflow-auto p-0 flex flex-col">
                  {resultsData.length > 0 && kpiData.length > 0 && (
                    <div className="shrink-0 p-2 flex items-center gap-2 overflow-x-auto" style={{ background: '#0d1117', borderBottom: '1px solid #30363d' }}>
                      {kpiData.map((kpi, idx) => (
                        <div key={idx} className="min-w-[155px] flex-1 p-2.5 flex flex-col transition-colors"
                          style={{ background: '#161b22', border: '1px solid #30363d' }}
                          onMouseEnter={e => (e.currentTarget as HTMLDivElement).style.borderColor = 'rgba(240,165,0,0.5)'}
                          onMouseLeave={e => (e.currentTarget as HTMLDivElement).style.borderColor = '#30363d'}
                        >
                          <span className="text-[10px] font-bold uppercase tracking-widest mb-1 flex items-center gap-1.5 whitespace-nowrap" style={{ color: '#8b949e' }}>
                            <Calculator size={10} style={{ color: '#f0a500' }} /> {kpi.col}
                          </span>
                          <div className="flex items-baseline gap-2 mt-1">
                            <div className="text-xl font-black tracking-tight" style={{ color: '#f0a500' }}>
                              {kpi.sum.toLocaleString(undefined, { maximumFractionDigits: 1 })}
                            </div>
                            <div className="text-[10px] font-bold" style={{ color: '#8b949e' }}>SUM</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex-1 relative overflow-auto">
                    <Table className="w-full">
                      <TableHeader style={{ background: '#0d1117', position: 'sticky', top: 0, zIndex: 10 }}>
                        <TableRow style={{ borderColor: '#30363d' }}>
                          {isQuerying ? (
                            <TableHead className="px-3 py-2 text-[11px] font-bold tracking-widest uppercase" style={{ color: '#f0a500' }}>compiling...</TableHead>
                          ) : resultsData.length > 0 ? (
                            Object.keys(resultsData[0]).map((h, i) => (
                              <TableHead key={i} className="whitespace-nowrap px-3 py-2 text-[11px] font-bold tracking-widest uppercase" style={{ color: '#f0a500', borderRight: '1px solid #30363d' }}>{h}</TableHead>
                            ))
                          ) : (
                            <TableHead className="px-3 py-2 text-[11px]" style={{ color: '#8b949e' }}>-- query outputs --</TableHead>
                          )}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {isQuerying ? (
                          <TableRow style={{ borderColor: 'transparent' }}>
                            <TableCell colSpan={Math.max(resultsData.length > 0 ? Object.keys(resultsData[0]).length : 1, 1)} className="h-64 text-center">
                              <div className="flex flex-col items-center justify-center gap-3" style={{ color: '#39d353' }}>
                                <Loader2 size={30} className="animate-spin" />
                                <p className="text-[13px] animate-pulse">// running query engine...</p>
                              </div>
                            </TableCell>
                          </TableRow>
                        ) : resultsData.length > 0 ? (
                          resultsData.map((row, i) => (
                            <TableRow key={i} className="transition-colors" style={{ borderColor: 'rgba(48,54,61,0.6)' }}
                              onMouseEnter={e => (e.currentTarget as HTMLTableRowElement).style.background = 'rgba(57,211,83,0.04)'}
                              onMouseLeave={e => (e.currentTarget as HTMLTableRowElement).style.background = 'transparent'}
                            >
                              {Object.keys(resultsData[0]).map((h, j) => (
                                <TableCell key={j} className="whitespace-nowrap px-3 py-2.5 text-[13px]" style={{ color: '#c9d1d9', borderRight: '1px solid rgba(48,54,61,0.3)' }}>
                                  {row[h] !== null && row[h] !== undefined ? String(row[h]) : ""}
                                </TableCell>
                              ))}
                            </TableRow>
                          ))
                        ) : (
                          <TableRow style={{ borderColor: 'transparent' }}>
                            <TableCell colSpan={1} className="h-64 text-center">
                              <div className="flex flex-col items-center justify-center gap-3" style={{ color: '#8b949e' }}>
                                <FileText size={40} style={{ opacity: 0.2 }} />
                                <p className="text-[13px] max-w-sm">
                                  {activeQuery ? "// 0 rows returned — refine your filters" : "// run a query to populate this view"}
                                </p>
                              </div>
                            </TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              </div>
            </TabsContent>

            {/* SQL Tab */}
            <TabsContent value="sql" className="m-0 h-full absolute w-full inset-0">
              <div className="h-full flex flex-col overflow-hidden" style={{ background: '#161b22', border: '1px solid #30363d' }}>
                <div className="py-2 px-3 shrink-0" style={{ background: '#0d1117', borderBottom: '1px solid #30363d' }}>
                  <h3 className="text-sm font-bold tracking-wide flex items-center gap-2" style={{ color: '#39d353' }}>
                    <span style={{ color: '#8b949e' }}>//</span> sql.transpiler
                  </h3>
                  <p className="text-[11px] mt-0.5" style={{ color: '#8b949e' }}>→ auto-generated SQL from natural language</p>
                </div>
                <div className="flex-1 overflow-auto p-3" style={{ background: 'rgba(13,17,23,0.5)' }}>
                  {generatedSql ? (
                    <div className="p-4 relative" style={{ background: '#0d1117', border: '1px solid #30363d' }}>
                      <div className="flex items-center gap-1.5 mb-4">
                        <div style={{ width: 10, height: 10, borderRadius: '50%', background: '#f85149' }} />
                        <div style={{ width: 10, height: 10, borderRadius: '50%', background: '#f0a500' }} />
                        <div style={{ width: 10, height: 10, borderRadius: '50%', background: '#39d353' }} />
                        <span className="ml-2 text-[10px] tracking-widest" style={{ color: '#8b949e' }}>query.sql — read only</span>
                      </div>
                      <pre className="text-[13px] whitespace-pre-wrap leading-relaxed" style={{ color: '#39d353', fontFamily: 'monospace' }}>
                        {generatedSql}
                      </pre>
                    </div>
                  ) : (
                    <div className="flex h-full flex-col items-center justify-center gap-3" style={{ color: '#8b949e' }}>
                      <Database size={44} style={{ opacity: 0.2 }} />
                      <p className="text-[13px]">// run a query to see generated SQL</p>
                    </div>
                  )}
                </div>
              </div>
            </TabsContent>

            {/* Graphs Tab */}
            <TabsContent value="graphs" className="m-0 h-full absolute w-full inset-0">
              <div className="h-full flex flex-col overflow-hidden" style={{ background: '#161b22', border: '1px solid #30363d' }}>
                <div className="py-2 px-3 shrink-0" style={{ background: '#0d1117', borderBottom: '1px solid #30363d' }}>
                  <h3 className="text-sm font-bold tracking-wide flex items-center gap-2" style={{ color: '#39d353' }}>
                    <span style={{ color: '#8b949e' }}>//</span> viz.renderer
                  </h3>
                  <p className="text-[11px] mt-0.5" style={{ color: '#8b949e' }}>
                    {chartConfig && chartConfig.type && chartConfig.type !== 'none'
                      ? `→ type:${chartConfig.type}  x:'${chartConfig.xAxis}'  y:'${chartConfig.yAxis}'`
                      : "→ no chartable output in current query"}
                  </p>
                </div>
                <div className="flex-1 p-3" style={{ background: 'rgba(13,17,23,0.5)' }}>
                  {resultsData.length > 0 && chartConfig && chartConfig.type && chartConfig.type !== 'none' ? (
                    <div className="h-full w-full p-4" style={{ background: '#0d1117', border: '1px solid #30363d' }}>
                      <ResponsiveContainer width="100%" height="100%">
                        {chartConfig.type.toLowerCase() === 'bar' ? (
                          <BarChart data={resultsData}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#30363d" />
                            <XAxis dataKey={chartConfig.xAxis} tick={{ fontSize: 11, fill: '#8b949e', fontFamily: 'monospace' }} tickLine={false} axisLine={{ stroke: '#30363d' }} tickMargin={12} />
                            <YAxis tick={{ fontSize: 11, fill: '#8b949e', fontFamily: 'monospace' }} tickLine={false} axisLine={{ stroke: '#30363d' }} tickMargin={12} />
                            <Tooltip cursor={{ fill: 'rgba(57,211,83,0.05)' }} contentStyle={{ background: '#161b22', border: '1px solid #30363d', borderRadius: 0, fontFamily: 'monospace', fontSize: 12, color: '#c9d1d9' }} />
                            <Bar dataKey={chartConfig.yAxis} fill="#39d353" radius={[0, 0, 0, 0]} barSize={36} />
                          </BarChart>
                        ) : chartConfig.type.toLowerCase() === 'line' ? (
                          <LineChart data={resultsData}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#30363d" />
                            <XAxis dataKey={chartConfig.xAxis} tick={{ fontSize: 11, fill: '#8b949e', fontFamily: 'monospace' }} tickLine={false} axisLine={{ stroke: '#30363d' }} tickMargin={12} />
                            <YAxis tick={{ fontSize: 11, fill: '#8b949e', fontFamily: 'monospace' }} tickLine={false} axisLine={{ stroke: '#30363d' }} tickMargin={12} />
                            <Tooltip contentStyle={{ background: '#161b22', border: '1px solid #30363d', borderRadius: 0, fontFamily: 'monospace', fontSize: 12, color: '#c9d1d9' }} />
                            <Line type="monotone" dataKey={chartConfig.yAxis} stroke="#39d353" strokeWidth={2} dot={{ r: 3, fill: '#39d353', strokeWidth: 0 }} activeDot={{ r: 5, fill: '#f0a500', strokeWidth: 0 }} />
                          </LineChart>
                        ) : chartConfig.type.toLowerCase() === 'pie' ? (
                          <PieChart>
                            <Pie data={resultsData} dataKey={chartConfig.yAxis} nameKey={chartConfig.xAxis} cx="50%" cy="50%" outerRadius={150} innerRadius={80} paddingAngle={2}>
                              {resultsData.map((_, index) => (
                                <Cell key={`cell-${index}`} fill={['#39d353', '#f0a500', '#58a6ff', '#bc8cff', '#f85149'][index % 5]} />
                              ))}
                            </Pie>
                            <Tooltip contentStyle={{ background: '#161b22', border: '1px solid #30363d', borderRadius: 0, fontFamily: 'monospace', fontSize: 12, color: '#c9d1d9' }} />
                          </PieChart>
                        ) : (
                          <div className="flex h-full items-center justify-center text-[13px]" style={{ color: '#8b949e' }}>// chart type unrecognized</div>
                        )}
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <div className="flex h-full flex-col items-center justify-center gap-3" style={{ color: '#8b949e' }}>
                      <div className="flex items-center justify-center" style={{ padding: 16, background: '#0d1117', border: '1px solid #30363d' }}>
                        <BarChart3 size={44} strokeWidth={1} style={{ opacity: 0.2 }} />
                      </div>
                      <div className="flex flex-col items-center">
                        <p className="text-sm" style={{ color: '#c9d1d9' }}>// visualization offline</p>
                        <p className="text-[12px] max-w-sm text-center mt-1.5">run an aggregation query to trigger chart generation</p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </TabsContent>

            {/* Correlation Matrix Tab */}
            <TabsContent value="correlation" className="m-0 h-full absolute w-full inset-0">
              <div className="h-full flex flex-col overflow-hidden" style={{ background: '#161b22', border: '1px solid #30363d' }}>
                <div className="py-2 px-3 shrink-0" style={{ background: '#0d1117', borderBottom: '1px solid #30363d' }}>
                  <h3 className="text-sm font-bold tracking-wide flex items-center gap-2" style={{ color: '#39d353' }}>
                    <span style={{ color: '#8b949e' }}>//</span> corr.matrix
                  </h3>
                  <p className="text-[11px] mt-0.5" style={{ color: '#8b949e' }}>→ pearson correlation coefficients (numeric only)</p>
                </div>
                <div className="flex-1 overflow-auto p-4" style={{ background: 'rgba(13,17,23,0.5)' }}>
                  {(() => {
                    const corr = computeCorrelations();
                    if (!corr) return (
                      <div className="flex h-full flex-col items-center justify-center gap-3 text-[13px]" style={{ color: '#8b949e' }}>
                        <Calculator size={40} style={{ opacity: 0.1 }} />
                        <span>// insifficient numeric data for correlation matrix</span>
                      </div>
                    );

                    return (
                      <div className="inline-block p-4" style={{ background: '#0d1117', border: '1px solid #30363d' }}>
                        <div className="flex">
                          <div className="w-24 shrink-0" />
                          {corr.cols.map(c => (
                            <div key={c} className="w-16 h-8 flex items-center justify-center text-[9px] font-bold text-center p-1 overflow-hidden" style={{ color: '#f0a500' }}>
                              {c}
                            </div>
                          ))}
                        </div>
                        {corr.matrix.map((row, i) => (
                          <div key={i} className="flex">
                            <div className="w-24 shrink-0 h-16 flex items-center justify-end pr-2 text-[9px] font-bold text-right overflow-hidden" style={{ color: '#f0a500' }}>
                              {row.row}
                            </div>
                            {corr.cols.map(col => {
                              const val = row[col] as number;
                              // Green for positive, Red for negative, Grey for zero
                              const color = val > 0 
                                ? `rgba(57, 211, 83, ${Math.abs(val) * 0.8})`
                                : val < 0 
                                  ? `rgba(248, 81, 73, ${Math.abs(val) * 0.8})`
                                  : 'transparent';
                              
                              return (
                                <div 
                                  key={col} 
                                  className="w-16 h-16 flex items-center justify-center text-[11px] font-bold border"
                                  style={{ 
                                    background: color, 
                                    borderColor: '#30363d',
                                    color: Math.abs(val) > 0.5 ? '#fff' : '#c9d1d9'
                                  }}
                                >
                                  {val}
                                </div>
                              );
                            })}
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              </div>
            </TabsContent>
          </div>
        </Tabs>
      </div>

      {/* Histogram Popover */}
      {histogramCol && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-black/80 backdrop-blur-sm" onClick={() => setHistogramCol(null)}>
          <div 
            className="w-full max-w-2xl h-[400px] flex flex-col items-center p-6 grow-0" 
            style={{ background: '#161b22', border: '1px solid #39d353', boxShadow: '0 0 40px rgba(57, 211, 83, 0.15)' }}
            onClick={e => e.stopPropagation()}
          >
            <div className="w-full flex justify-between items-center mb-6">
              <h4 className="text-sm font-bold tracking-[0.2em] uppercase" style={{ color: '#39d353' }}>
                // distribution: {histogramCol}
              </h4>
              <button onClick={() => setHistogramCol(null)} className="p-1 hover:bg-white/5" style={{ color: '#8b949e' }}>
                <Square size={14} />
              </button>
            </div>
            <div className="flex-1 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={histogramData}>
                  <XAxis 
                    dataKey="label" 
                    tick={{ fontSize: 9, fill: '#8b949e', fontFamily: 'monospace' }} 
                    interval={0}
                    angle={-45}
                    textAnchor="end"
                    height={60}
                  />
                  <YAxis tick={{ fontSize: 10, fill: '#8b949e', fontFamily: 'monospace' }} />
                  <Tooltip 
                    contentStyle={{ background: '#0d1117', border: '1px solid #30363d', borderRadius: 0, fontFamily: 'monospace', fontSize: 11 }}
                    itemStyle={{ color: '#39d353' }}
                  />
                  <Bar dataKey="count" fill="#39d353" radius={[0, 0, 0, 0]}>
                    {histogramData.map((_, index) => (
                      <Cell key={`cell-${index}`} fill={index % 2 === 0 ? '#39d353' : '#2ea043'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
