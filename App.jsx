import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Flag,
  GraduationCap,
  History,
  LogIn,
  LogOut,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  XCircle,
  AlertTriangle,
  BarChart3,
  FileText,
} from 'lucide-react';
import {
  auth,
  isFirebaseConfigured,
  isAdminUser,
  signInWithGoogle,
  signOutUser,
  saveAttemptToCloud,
  fetchUserAttemptsFromCloud,
  fetchAllAttemptsFromCloud,
  deleteAttemptFromCloud,
} from './firebase';
import { WEEKS_META, ALL_EXAMS } from './data/courseMeta';
import { buildFallbackQuestions } from './data/questionBank';

const STORAGE_ATTEMPTS_KEY = 'dhf109_attempts_v1';
const STORAGE_EXAM_CACHE_KEY = 'dhf109_exam_cache_v1';

function readStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota errors
  }
}

function formatDuration(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatDate(iso) {
  try {
    return new Date(iso).toLocaleString('tr-TR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function App() {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(isFirebaseConfigured);
  const [demoRole, setDemoRole] = useState('student'); // 'student' | 'admin'
  const [activeTab, setActiveTab] = useState('exams'); // 'exams' | 'history' | 'admin'
  const [examFilter, setExamFilter] = useState('all'); // 'all' | 'weekly' | 'resit'
  const [historyFilter, setHistoryFilter] = useState('all');
  const [adminSearch, setAdminSearch] = useState('');

  const [attempts, setAttempts] = useState(() => readStorage(STORAGE_ATTEMPTS_KEY, []));
  const [adminAttempts, setAdminAttempts] = useState([]);
  const [loadingAdmin, setLoadingAdmin] = useState(false);

  const [activeExam, setActiveExam] = useState(null);
  const [examQuestions, setExamQuestions] = useState([]);
  const [examSourceLabel, setExamSourceLabel] = useState('');
  const [loadingExam, setLoadingExam] = useState(false);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState({});
  const [flagged, setFlagged] = useState({});
  const [elapsedSec, setElapsedSec] = useState(0);
  const [showFinishModal, setShowFinishModal] = useState(false);
  const [showClearModal, setShowClearModal] = useState(false);

  const [resultAttempt, setResultAttempt] = useState(null);
  const [reviewFilter, setReviewFilter] = useState('all'); // 'all' | 'wrong' | 'blank' | 'correct'
  const [toast, setToast] = useState('');

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) return undefined;
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setUser(fbUser);
      setAuthLoading(false);
      if (fbUser) {
        try {
          const cloudAttempts = await fetchUserAttemptsFromCloud(fbUser.uid);
          if (cloudAttempts.length > 0) {
            setAttempts(cloudAttempts);
            writeStorage(STORAGE_ATTEMPTS_KEY, cloudAttempts);
          }
        } catch (err) {
          console.error('Firestore read error:', err);
        }
      }
    });
    return () => unsub();
  }, []);

  const canAccessAdmin = isFirebaseConfigured ? isAdminUser(user) : demoRole === 'admin';

  useEffect(() => {
    if (activeTab !== 'admin' || !canAccessAdmin) return;
    if (!isFirebaseConfigured) {
      setAdminAttempts(attempts);
      return;
    }
    setLoadingAdmin(true);
    fetchAllAttemptsFromCloud()
      .then((rows) => setAdminAttempts(rows))
      .catch(() => showToast('Sınıf verileri yüklenemedi. Firestore kurallarını kontrol edin.'))
      .finally(() => setLoadingAdmin(false));
  }, [activeTab, canAccessAdmin, attempts]);

  useEffect(() => {
    if (!activeExam || resultAttempt) return undefined;
    const id = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [activeExam, resultAttempt]);

  const handleGoogleLogin = async () => {
    if (!isFirebaseConfigured) {
      showToast('Demo moddasınız. Firebase anahtarlarını Vercel ortam değişkenlerine ekleyince gerçek Google girişi açılır.');
      return;
    }
    try {
      await signInWithGoogle();
      showToast('Google hesabıyla giriş yapıldı.');
    } catch (err) {
      showToast(`Giriş başarısız: ${err.message}`);
    }
  };

  const handleLogout = async () => {
    if (isFirebaseConfigured) {
      await signOutUser();
    }
    setUser(null);
    setActiveTab('exams');
    showToast('Çıkış yapıldı.');
  };

  const startExam = async (exam) => {
    setLoadingExam(true);
    setResultAttempt(null);
    setAnswers({});
    setFlagged({});
    setCurrentIdx(0);
    setElapsedSec(0);
    setShowFinishModal(false);

    const cache = readStorage(STORAGE_EXAM_CACHE_KEY, {});
    if (cache[exam.id]?.questions?.length === 25) {
      setActiveExam(exam);
      setExamQuestions(cache[exam.id].questions);
      setExamSourceLabel(cache[exam.id].sourceLabel || 'Önbellek');
      setLoadingExam(false);
      return;
    }

    try {
      const syllabusSummary = WEEKS_META.filter((w) => exam.weekNumbers.includes(w.week))
        .map((w) => `${w.label} (${w.title} - PDF: ${w.file})`)
        .join('\n');

      const res = await fetch('/api/generate-exam', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          examId: exam.id,
          title: exam.title,
          weekNumbers: exam.weekNumbers,
          syllabusSummary,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.questions) && data.questions.length > 0) {
          cache[exam.id] = {
            questions: data.questions,
            sourceLabel: 'Gemini AI ile Üretildi',
          };
          writeStorage(STORAGE_EXAM_CACHE_KEY, cache);
          setActiveExam(exam);
          setExamQuestions(data.questions);
          setExamSourceLabel('Gemini AI ile Üretildi');
          setLoadingExam(false);
          return;
        }
      }
    } catch {
      // Fallback below
    }

    const fallback = buildFallbackQuestions(exam, 25);
    setActiveExam(exam);
    setExamQuestions(fallback);
    setExamSourceLabel('Dahili DHF-109 Soru Bankası');
    setLoadingExam(false);
  };

  const finishExam = async () => {
    if (!activeExam) return;
    setShowFinishModal(false);

    let correct = 0;
    let wrong = 0;
    let blank = 0;
    const topicStats = {};

    const items = examQuestions.map((q, idx) => {
      const selected = answers[idx];
      let status = 'blank';
      if (selected === undefined || selected === null) {
        blank += 1;
      } else if (selected === q.correctIndex) {
        correct += 1;
        status = 'correct';
      } else {
        wrong += 1;
        status = 'wrong';
      }

      const key = `${q.sourceWeek}::${q.topic}`;
      if (!topicStats[key]) {
        topicStats[key] = {
          topic: q.topic,
          sourceWeek: q.sourceWeek,
          sourceFile: q.sourceFile,
          slideRef: q.slideRef,
          total: 0,
          correct: 0,
          wrong: 0,
          blank: 0,
        };
      }
      topicStats[key].total += 1;
      topicStats[key][status] += 1;

      return {
        ...q,
        selectedIndex: selected ?? null,
        status,
      };
    });

    const total = examQuestions.length || 1;
    const score = Math.round((correct / total) * 100);
    const topicBreakdown = Object.values(topicStats).sort((a, b) => {
      const accA = a.correct / a.total;
      const accB = b.correct / b.total;
      return accA - accB;
    });

    const attempt = {
      id: `att-${Date.now()}`,
      uid: user?.uid || 'demo-user',
      studentName: user?.displayName || (demoRole === 'admin' ? 'Dr. Öğretim Üyesi (Demo)' : 'Demo Öğrenci'),
      studentEmail: user?.email || (demoRole === 'admin' ? 'admin@demo.local' : 'ogrenci@demo.local'),
      examId: activeExam.id,
      examTitle: activeExam.title,
      examType: activeExam.type,
      examWeek: activeExam.week,
      sourceLabel: examSourceLabel,
      total,
      correct,
      wrong,
      blank,
      score,
      passed: score >= 60,
      durationSec: elapsedSec,
      completedAt: new Date().toISOString(),
      topicBreakdown,
      weakTopics: topicBreakdown.filter((t) => t.correct / t.total < 0.7).map((t) => t.topic),
      items,
    };

    const nextAttempts = [attempt, ...attempts];
    setAttempts(nextAttempts);
    writeStorage(STORAGE_ATTEMPTS_KEY, nextAttempts);
    setResultAttempt(attempt);
    setReviewFilter('all');

    if (isFirebaseConfigured && user) {
      try {
        const cloudId = await saveAttemptToCloud(attempt);
        if (cloudId) {
          attempt.cloudId = cloudId;
          const synced = nextAttempts.map((a) => (a.id === attempt.id ? { ...a, cloudId } : a));
          setAttempts(synced);
          writeStorage(STORAGE_ATTEMPTS_KEY, synced);
        }
        showToast('Sonuç Google hesabınıza ve takip paneline kaydedildi.');
      } catch {
        showToast('Yerel olarak kaydedildi; bulut kaydı başarısız oldu.');
      }
    } else {
      showToast('Sınav tamamlandı ve sonuç geçmişe kaydedildi.');
    }
  };

  const filteredExams = useMemo(() => {
    if (examFilter === 'all') return ALL_EXAMS;
    return ALL_EXAMS.filter((e) => e.type === examFilter);
  }, [examFilter]);

  const filteredHistory = useMemo(() => {
    if (historyFilter === 'all') return attempts;
    return attempts.filter((a) => a.examType === historyFilter);
  }, [attempts, historyFilter]);

  const historySummary = useMemo(() => {
    if (attempts.length === 0) {
      return { avg: 0, best: 0, weakest: [], strongest: [] };
    }
    const avg = Math.round(attempts.reduce((s, a) => s + a.score, 0) / attempts.length);
    const best = Math.max(...attempts.map((a) => a.score));
    const map = {};
    attempts.forEach((a) => {
      (a.topicBreakdown || []).forEach((t) => {
        if (!map[t.topic]) map[t.topic] = { topic: t.topic, correct: 0, total: 0, sourceFile: t.sourceFile, sourceWeek: t.sourceWeek };
        map[t.topic].correct += t.correct;
        map[t.topic].total += t.total;
      });
    });
    const list = Object.values(map).map((x) => ({
      ...x,
      acc: x.total ? Math.round((x.correct / x.total) * 100) : 0,
    }));
    const weakest = [...list].sort((a, b) => a.acc - b.acc).slice(0, 3);
    const strongest = [...list].sort((a, b) => b.acc - a.acc).slice(0, 3);
    return { avg, best, weakest, strongest };
  }, [attempts]);

  const filteredAdminAttempts = useMemo(() => {
    const q = adminSearch.trim().toLowerCase();
    if (!q) return adminAttempts;
    return adminAttempts.filter(
      (a) =>
        (a.studentName || '').toLowerCase().includes(q) ||
        (a.studentEmail || '').toLowerCase().includes(q) ||
        (a.examTitle || '').toLowerCase().includes(q)
    );
  }, [adminAttempts, adminSearch]);

  const exportAdminCSV = () => {
    const header = ['Tarih', 'Öğrenci Adı', 'E-posta', 'Sınav', 'Puan', 'Doğru', 'Yanlış', 'Boş', 'Süre (sn)', 'Zayıf Konular'];
    const rows = filteredAdminAttempts.map((a) => [
      a.completedAt,
      a.studentName || '',
      a.studentEmail || '',
      a.examTitle || '',
      a.score,
      a.correct,
      a.wrong,
      a.blank,
      a.durationSec,
      (a.weakTopics || []).join(' | '),
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    downloadFile('dhf109_ogrenci_sonuclari.csv', `\uFEFF${csv}`, 'text/csv;charset=utf-8;');
  };

  const clearHistory = async () => {
    setShowClearModal(false);
    if (isFirebaseConfigured && user) {
      await Promise.all(
        attempts.filter((a) => a.cloudId).map((a) => deleteAttemptFromCloud(a.cloudId).catch(() => null))
      );
    }
    setAttempts([]);
    writeStorage(STORAGE_ATTEMPTS_KEY, []);
    showToast('Sınav geçmişi temizlendi.');
  };

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-600">
        Oturum kontrol ediliyor...
      </div>
    );
  }

  // ===================== ACTIVE EXAM VIEW =====================
  if (activeExam && !resultAttempt) {
    const q = examQuestions[currentIdx];
    const answeredCount = Object.keys(answers).length;
    const progressPct = Math.round((answeredCount / examQuestions.length) * 100);

    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
          <div className="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-teal-700 uppercase tracking-wide">
                {examSourceLabel}
              </div>
              <h1 className="text-sm sm:text-base font-bold text-slate-900">{activeExam.title}</h1>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-sm font-mono">
                <Clock className="w-4 h-4 text-teal-700" />
                {formatDuration(elapsedSec)}
              </div>
              <button
                onClick={() => setShowFinishModal(true)}
                className="px-4 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition"
              >
                Sınavı Bitir
              </button>
            </div>
          </div>
          <div className="h-1 bg-slate-200">
            <div className="h-1 bg-teal-600 transition-all" style={{ width: `${progressPct}%` }} />
          </div>
        </header>

        <main className="max-w-6xl mx-auto w-full px-4 py-6 grid grid-cols-1 lg:grid-cols-4 gap-6 flex-1">
          <section className="lg:col-span-3 bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-7 flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1 rounded-full bg-teal-50 text-teal-800 text-xs font-bold">
                  Soru {currentIdx + 1} / {examQuestions.length}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 text-xs font-semibold">
                  {q.difficulty}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-xs">
                  {q.sourceWeek}. Hafta
                </span>
              </div>
              <button
                onClick={() => setFlagged((prev) => ({ ...prev, [currentIdx]: !prev[currentIdx] }))}
                className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold border transition ${
                  flagged[currentIdx]
                    ? 'bg-amber-100 border-amber-300 text-amber-800'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Flag className="w-3.5 h-3.5" />
                {flagged[currentIdx] ? 'İşaretlendi' : 'Gözden Geçir'}
              </button>
            </div>

            <p className="text-base sm:text-lg font-medium text-slate-900 leading-relaxed mb-6">
              {q.question}
            </p>

            <div className="space-y-3 flex-1">
              {q.options.map((opt, oIdx) => {
                const selected = answers[currentIdx] === oIdx;
                const letter = ['A', 'B', 'C', 'D', 'E'][oIdx];
                return (
                  <button
                    key={oIdx}
                    onClick={() => setAnswers((prev) => ({ ...prev, [currentIdx]: oIdx }))}
                    className={`w-full text-left p-4 rounded-xl border-2 transition flex items-start gap-3 ${
                      selected
                        ? 'border-teal-600 bg-teal-50/70 text-slate-900'
                        : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <span
                      className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 ${
                        selected ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {letter}
                    </span>
                    <span className="text-sm sm:text-base pt-0.5">{opt}</span>
                  </button>
                );
              })}
            </div>

            <div className="mt-7 pt-4 border-t border-slate-100 flex items-center justify-between">
              <button
                onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                disabled={currentIdx === 0}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 text-slate-700 text-sm font-medium disabled:opacity-40 hover:bg-slate-50"
              >
                <ChevronLeft className="w-4 h-4" /> Önceki
              </button>
              <button
                onClick={() => {
                  if (currentIdx === examQuestions.length - 1) {
                    setShowFinishModal(true);
                  } else {
                    setCurrentIdx((i) => i + 1);
                  }
                }}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold"
              >
                {currentIdx === examQuestions.length - 1 ? 'Bitir ve Değerlendir' : 'Sonraki'}
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </section>

          <aside className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 h-fit">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
              Soru Paleti ({answeredCount}/{examQuestions.length})
            </h2>
            <div className="grid grid-cols-5 gap-2">
              {examQuestions.map((_, i) => {
                const isCur = i === currentIdx;
                const isAns = answers[i] !== undefined;
                const isFlg = Boolean(flagged[i]);
                return (
                  <button
                    key={i}
                    onClick={() => setCurrentIdx(i)}
                    className={`h-9 rounded-lg text-xs font-bold transition relative border ${
                      isCur
                        ? 'ring-2 ring-teal-600 border-teal-600 bg-white text-teal-800'
                        : isAns
                          ? 'bg-teal-700 border-teal-700 text-white'
                          : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {i + 1}
                    {isFlg && (
                      <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-500 border border-white" />
                    )}
                  </button>
                );
              })}
            </div>
            <button
              onClick={() => {
                setActiveExam(null);
                setResultAttempt(null);
              }}
              className="mt-5 w-full py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-500 hover:bg-slate-50"
            >
              Sınavdan Çık (Kaydedilmez)
            </button>
          </aside>
        </main>

        {showFinishModal && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl">
              <h3 className="text-lg font-bold text-slate-900 mb-2">Sınavı bitirmek istiyor musun?</h3>
              <p className="text-sm text-slate-600 mb-5">
                Toplam <strong>{examQuestions.length}</strong> sorudan{' '}
                <strong>{answeredCount}</strong> tanesini işaretledin,{' '}
                <strong>{examQuestions.length - answeredCount}</strong> soru boş bırakılacak.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setShowFinishModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Devam Et
                </button>
                <button
                  onClick={finishExam}
                  className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold"
                >
                  Evet, Sonucu Göster
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ===================== RESULT / FEEDBACK VIEW =====================
  if (resultAttempt) {
    const filteredItems = resultAttempt.items.filter((it) => {
      if (reviewFilter === 'all') return true;
      return it.status === reviewFilter;
    });
    const studyPriorities = resultAttempt.topicBreakdown.filter((t) => t.correct / t.total < 0.75);

    return (
      <div className="min-h-screen bg-slate-50 py-6 px-4">
        <div className="max-w-5xl mx-auto space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold mb-2 ${
                  resultAttempt.passed ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                }`}>
                  {resultAttempt.passed ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                  {resultAttempt.passed ? 'Başarılı (≥60)' : 'Tekrar Çalışılmalı (<60)'}
                </span>
                <h1 className="text-xl sm:text-2xl font-bold text-slate-900">{resultAttempt.examTitle}</h1>
                <p className="text-sm text-slate-500 mt-1">
                  {formatDate(resultAttempt.completedAt)} • Süre: {formatDuration(resultAttempt.durationSec)}
                </p>
              </div>
              <div className="text-right">
                <div className="text-4xl font-extrabold text-teal-700">{resultAttempt.score}</div>
                <div className="text-xs font-semibold text-slate-500">100 Puan Üzerinden</div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 mt-6">
              <div className="rounded-xl bg-emerald-50 p-3 text-center">
                <div className="text-2xl font-bold text-emerald-700">{resultAttempt.correct}</div>
                <div className="text-xs font-semibold text-emerald-800">Doğru</div>
              </div>
              <div className="rounded-xl bg-rose-50 p-3 text-center">
                <div className="text-2xl font-bold text-rose-700">{resultAttempt.wrong}</div>
                <div className="text-xs font-semibold text-rose-800">Yanlış</div>
              </div>
              <div className="rounded-xl bg-slate-100 p-3 text-center">
                <div className="text-2xl font-bold text-slate-700">{resultAttempt.blank}</div>
                <div className="text-xs font-semibold text-slate-600">Boş</div>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap gap-2">
              <button
                onClick={() => {
                  setResultAttempt(null);
                  setActiveExam(null);
                  setActiveTab('exams');
                }}
                className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold"
              >
                Sınav Listesine Dön
              </button>
              <button
                onClick={() => {
                  setResultAttempt(null);
                  setActiveExam(null);
                  setActiveTab('history');
                }}
                className="px-4 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-semibold"
              >
                Geçmiş Sonuçlarım
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-4">
                <BarChart3 className="w-4 h-4 text-teal-700" />
                Konu Bazlı Başarı
              </h2>
              <div className="space-y-3">
                {resultAttempt.topicBreakdown.map((t, i) => {
                  const pct = Math.round((t.correct / t.total) * 100);
                  return (
                    <div key={i}>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="font-medium text-slate-800 truncate pr-2">
                          {t.sourceWeek}. Hft — {t.topic}
                        </span>
                        <span className="font-bold text-slate-600 shrink-0">
                          {t.correct}/{t.total} (%{pct})
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            pct >= 75 ? 'bg-emerald-500' : pct >= 50 ? 'bg-amber-500' : 'bg-rose-500'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-amber-200 bg-amber-50/40 p-5 shadow-sm">
              <h2 className="text-sm font-bold text-amber-900 flex items-center gap-2 mb-3">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                Çalışman Gereken Konular & Slayt Yönlendirmesi
              </h2>
              {studyPriorities.length === 0 ? (
                <p className="text-sm text-emerald-700 font-medium">
                  Harika! Tüm konularda %75 ve üzeri başarı sağladın.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {studyPriorities.map((t, i) => (
                    <li key={i} className="bg-white rounded-xl border border-amber-200 p-3 text-xs">
                      <div className="font-bold text-slate-900">
                        {t.sourceWeek}. Hafta — {t.topic} ({t.wrong + t.blank} eksik)
                      </div>
                      <div className="text-slate-600 mt-1 flex items-start gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-teal-700 shrink-0 mt-0.5" />
                        <span>
                          <strong>{t.sourceFile}</strong> — {t.slideRef}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <h2 className="text-base font-bold text-slate-900">Soru Bazlı Çözüm ve Açıklamalar</h2>
              <div className="flex gap-1.5">
                {[
                  ['all', 'Tümü'],
                  ['wrong', 'Yanlışlar'],
                  ['blank', 'Boşlar'],
                  ['correct', 'Doğrular'],
                ].map(([val, label]) => (
                  <button
                    key={val}
                    onClick={() => setReviewFilter(val)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                      reviewFilter === val
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-4">
              {filteredItems.map((it, idx) => (
                <div key={idx} className="rounded-xl border border-slate-200 p-4">
                  <div className="flex flex-wrap items-center gap-2 mb-2 text-xs">
                    <span
                      className={`px-2 py-0.5 rounded-full font-bold ${
                        it.status === 'correct'
                          ? 'bg-emerald-100 text-emerald-800'
                          : it.status === 'wrong'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {it.status === 'correct' ? 'Doğru' : it.status === 'wrong' ? 'Yanlış' : 'Boş'}
                    </span>
                    <span className="font-semibold text-teal-800">{it.sourceWeek}. Hafta — {it.topic}</span>
                  </div>
                  <p className="text-sm font-medium text-slate-900 mb-2">{it.question}</p>
                  <div className="text-xs space-y-1 mb-2">
                    <div className="text-emerald-700">
                      <strong>Doğru Cevap:</strong> {['A', 'B', 'C', 'D', 'E'][it.correctIndex]}) {it.options[it.correctIndex]}
                    </div>
                    {it.selectedIndex !== null && it.selectedIndex !== it.correctIndex && (
                      <div className="text-rose-700">
                        <strong>Senin Cevabın:</strong> {['A', 'B', 'C', 'D', 'E'][it.selectedIndex]}) {it.options[it.selectedIndex]}
                      </div>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 bg-slate-50 rounded-lg p-2.5 leading-relaxed">
                    <strong>Açıklama:</strong> {it.explanation}
                    <br />
                    <span className="text-teal-700 font-medium">
                      Kaynak: {it.sourceFile} ({it.slideRef})
                    </span>
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ===================== MAIN SHELL =====================
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl text-sm shadow-lg">
          {toast}
        </div>
      )}

      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-700 text-white flex items-center justify-center">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-extrabold text-slate-900 leading-tight">
                DHF-109 Mikrobiyoloji
              </h1>
              <p className="text-xs text-slate-500">
                İstanbul Gelişim Üni. • Deneme Sınavı & Öğrenci Takip Sistemi
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isFirebaseConfigured ? (
              user ? (
                <div className="flex items-center gap-2">
                  <div className="hidden sm:block text-right">
                    <div className="text-xs font-bold text-slate-900">{user.displayName}</div>
                    <div className="text-[11px] text-slate-500">{user.email}</div>
                  </div>
                  <button
                    onClick={handleLogout}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <LogOut className="w-3.5 h-3.5" /> Çıkış
                  </button>
                </div>
              ) : (
                <button
                  onClick={handleGoogleLogin}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
                >
                  <LogIn className="w-3.5 h-3.5" /> Google ile Giriş Yap
                </button>
              )
            ) : (
              <div className="flex items-center gap-1.5 bg-amber-50 border border-amber-200 rounded-lg p-1">
                <button
                  onClick={() => setDemoRole('student')}
                  className={`px-2.5 py-1 rounded text-[11px] font-bold transition ${
                    demoRole === 'student' ? 'bg-white text-slate-900 shadow-sm' : 'text-amber-800'
                  }`}
                >
                  Öğrenci (Demo)
                </button>
                <button
                  onClick={() => setDemoRole('admin')}
                  className={`px-2.5 py-1 rounded text-[11px] font-bold transition ${
                    demoRole === 'admin' ? 'bg-teal-700 text-white shadow-sm' : 'text-amber-800'
                  }`}
                >
                  Hoca Paneli (Demo)
                </button>
              </div>
            )}
          </div>
        </div>

        <nav className="max-w-6xl mx-auto px-4 flex gap-1 border-t border-slate-100">
          <button
            onClick={() => setActiveTab('exams')}
            className={`flex items-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-semibold border-b-2 transition ${
              activeTab === 'exams'
                ? 'border-teal-700 text-teal-800'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <BookOpen className="w-4 h-4" /> Sınavlar (36)
          </button>
          <button
            onClick={() => setActiveTab('history')}
            className={`flex items-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-semibold border-b-2 transition ${
              activeTab === 'history'
                ? 'border-teal-700 text-teal-800'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <History className="w-4 h-4" /> Geçmiş Sonuçlarım ({attempts.length})
          </button>
          {canAccessAdmin && (
            <button
              onClick={() => setActiveTab('admin')}
              className={`flex items-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-semibold border-b-2 transition ${
                activeTab === 'admin'
                  ? 'border-teal-700 text-teal-800'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Users className="w-4 h-4" /> Öğrenci Takip Paneli
            </button>
          )}
        </nav>
      </header>

      <main className="max-w-6xl mx-auto w-full px-4 py-6 flex-1">
        {!isFirebaseConfigured && (
          <div className="mb-5 rounded-xl bg-teal-50 border border-teal-200 px-4 py-3 text-xs text-teal-900 flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
            <div>
              <strong>Yerel / Demo Modu Aktif:</strong> Google ile giriş ve gerçek çoklu öğrenci takibi için{' '}
              <code>README.md</code> dosyasındaki Firebase & Vercel ortam değişkenlerini tanımlayın.
              Bu modda tüm sınavlar ve geçmiş sonuçlar tarayıcınızda saklanır.
            </div>
          </div>
        )}

        {activeTab === 'exams' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Deneme Sınavları</h2>
                <p className="text-xs text-slate-500">
                  13 hafta × 2 sınav (A & B) + 10 genel bütünleme sınavı • Her sınav 25 soru • 8. hafta sunumu hariç
                </p>
              </div>
              <div className="flex gap-1.5">
                {[
                  ['all', 'Tümü (36)'],
                  ['weekly', 'Haftalık (26)'],
                  ['resit', 'Genel Bütünleme (10)'],
                ].map(([val, label]) => (
                  <button
                    key={val}
                    onClick={() => setExamFilter(val)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                      examFilter === val
                        ? 'bg-teal-700 text-white'
                        : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {loadingExam ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-600">
                <Sparkles className="w-6 h-6 text-teal-700 mx-auto mb-2 animate-pulse" />
                Sınav soruları hazırlanıyor...
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredExams.map((exam) => {
                  const past = attempts.filter((a) => a.examId === exam.id);
                  const bestScore = past.length ? Math.max(...past.map((p) => p.score)) : null;
                  return (
                    <div
                      key={exam.id}
                      className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col justify-between hover:border-teal-300 transition"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                              exam.type === 'weekly'
                                ? 'bg-teal-50 text-teal-800'
                                : 'bg-amber-50 text-amber-800'
                            }`}
                          >
                            {exam.type === 'weekly' ? `Sınav ${exam.variant}` : `Bütünleme #${exam.variant}`}
                          </span>
                          {bestScore !== null && (
                            <span className="text-[11px] font-bold text-emerald-700">
                              En iyi: {bestScore} puan
                            </span>
                          )}
                        </div>
                        <h3 className="text-sm font-bold text-slate-900 mb-1">{exam.title}</h3>
                        <p className="text-[11px] text-slate-500">
                          {exam.questionCount} soru • {exam.durationMin} dk önerilen •{' '}
                          {past.length > 0 ? `${past.length} kez çözüldü` : 'Henüz çözülmedi'}
                        </p>
                      </div>
                      <button
                        onClick={() => startExam(exam)}
                        className="mt-4 w-full py-2 rounded-lg bg-slate-900 hover:bg-teal-700 text-white text-xs font-semibold transition"
                      >
                        {past.length > 0 ? 'Tekrar Çöz' : 'Sınavı Başlat'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'history' && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white rounded-2xl border border-slate-200 p-4">
                <div className="text-xs font-semibold text-slate-500">Toplam Çözülen</div>
                <div className="text-3xl font-extrabold text-slate-900 mt-1">{attempts.length}</div>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 p-4">
                <div className="text-xs font-semibold text-slate-500">Genel Ortalama</div>
                <div className="text-3xl font-extrabold text-teal-700 mt-1">{historySummary.avg}</div>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 p-4">
                <div className="text-xs font-semibold text-slate-500">En Yüksek Puan</div>
                <div className="text-3xl font-extrabold text-emerald-700 mt-1">{historySummary.best}</div>
              </div>
            </div>

            {historySummary.weakest.length > 0 && (
              <div className="bg-white rounded-2xl border border-slate-200 p-4">
                <h3 className="text-sm font-bold text-slate-900 mb-2">Öncelikli Tekrar Edilmesi Gereken Konular</h3>
                <div className="flex flex-wrap gap-2">
                  {historySummary.weakest.map((w, i) => (
                    <span
                      key={i}
                      className="px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold"
                    >
                      {w.sourceWeek}. Hft — {w.topic} (%{w.acc})
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-1.5">
                {[
                  ['all', 'Tümü'],
                  ['weekly', 'Haftalık'],
                  ['resit', 'Genel Bütünleme'],
                ].map(([val, label]) => (
                  <button
                    key={val}
                    onClick={() => setHistoryFilter(val)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                      historyFilter === val ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() =>
                    downloadFile(
                      'dhf109_sinav_gecmisi.json',
                      JSON.stringify(attempts, null, 2),
                      'application/json'
                    )
                  }
                  disabled={attempts.length === 0}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 disabled:opacity-40"
                >
                  <Download className="w-3.5 h-3.5" /> JSON Dışa Aktar
                </button>
                <button
                  onClick={() => setShowClearModal(true)}
                  disabled={attempts.length === 0}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-xs font-semibold text-rose-700 disabled:opacity-40"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Temizle
                </button>
              </div>
            </div>

            {filteredHistory.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
                Henüz tamamlanmış sınav kaydınız yok. İlk denemeyi çözmek için <strong>Sınavlar</strong> sekmesine geçin.
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                    <tr>
                      <th className="text-left px-4 py-3">Tarih</th>
                      <th className="text-left px-4 py-3">Sınav</th>
                      <th className="text-center px-4 py-3">Puan</th>
                      <th className="text-center px-4 py-3">D / Y / B</th>
                      <th className="text-right px-4 py-3">İşlem</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredHistory.map((a) => (
                      <tr key={a.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">{formatDate(a.completedAt)}</td>
                        <td className="px-4 py-3 font-medium text-slate-900">{a.examTitle}</td>
                        <td className="px-4 py-3 text-center">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                            a.passed ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                          }`}>
                            {a.score}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center text-xs text-slate-600">
                          {a.correct} / {a.wrong} / {a.blank}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            onClick={() => setResultAttempt(a)}
                            className="text-xs font-semibold text-teal-700 hover:underline"
                          >
                            Dönütü Gör
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {activeTab === 'admin' && canAccessAdmin && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Hoca Öğrenci Takip Paneli</h2>
                <p className="text-xs text-slate-500">
                  Google ile giriş yapan tüm öğrencilerin sınav sonuçları ve zayıf konuları burada listelenir.
                </p>
              </div>
              <div className="flex gap-2">
                <input
                  value={adminSearch}
                  onChange={(e) => setAdminSearch(e.target.value)}
                  placeholder="Öğrenci, e-posta veya sınav ara..."
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs w-56"
                />
                <button
                  onClick={exportAdminCSV}
                  disabled={filteredAdminAttempts.length === 0}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-700 text-white text-xs font-semibold disabled:opacity-40"
                >
                  <Download className="w-3.5 h-3.5" /> CSV İndir
                </button>
              </div>
            </div>

            {loadingAdmin ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
                Öğrenci kayıtları yükleniyor...
              </div>
            ) : filteredAdminAttempts.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
                Henüz kayıtlı öğrenci denemesi yok. Firebase bağlandığında Google ile giriş yapan tüm öğrencilerin sonuçları otomatik düşer.
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                    <tr>
                      <th className="text-left px-4 py-3">Öğrenci</th>
                      <th className="text-left px-4 py-3">Sınav</th>
                      <th className="text-center px-4 py-3">Puan</th>
                      <th className="text-left px-4 py-3">Zayıf Konular</th>
                      <th className="text-left px-4 py-3">Tarih</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredAdminAttempts.map((a) => (
                      <tr key={a.cloudId || a.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900 text-xs">{a.studentName}</div>
                          <div className="text-[11px] text-slate-500">{a.studentEmail}</div>
                        </td>
                        <td className="px-4 py-3 text-xs font-medium text-slate-800">{a.examTitle}</td>
                        <td className="px-4 py-3 text-center">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                            a.passed ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                          }`}>
                            {a.score}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-[11px] text-slate-600 max-w-xs truncate">
                          {(a.weakTopics || []).join(', ') || '—'}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                          {formatDate(a.completedAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </main>

      {showClearModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-xl">
            <h3 className="text-base font-bold text-slate-900 mb-2">Geçmişi temizle</h3>
            <p className="text-sm text-slate-600 mb-5">
              Tüm sınav sonuçların kalıcı olarak silinecek. Emin misin?
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowClearModal(false)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-200 text-sm font-medium"
              >
                Vazgeç
              </button>
              <button
                onClick={clearHistory}
                className="px-3.5 py-1.5 rounded-lg bg-rose-600 text-white text-sm font-semibold"
              >
                Sil
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
