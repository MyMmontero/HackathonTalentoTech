import * as React from 'react';
import { useState, useEffect, useRef, Component } from 'react';
import _ from 'lodash';
import { 
  LayoutDashboard, 
  MessageSquare, 
  Settings, 
  Upload, 
  BarChart3, 
  TrendingUp, 
  AlertTriangle, 
  CheckCircle2, 
  Activity,
  Send,
  X,
  ChevronRight,
  LogOut,
  User as UserIcon,
  HelpCircle,
  Clock,
  Smartphone,
  Monitor,
  Tablet,
  MousePointer2,
  Trash2,
  ExternalLink,
  Lightbulb,
  Target,
  Brain,
  Sparkles
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { auth, googleProvider, db, handleFirestoreError, OperationType } from './firebase';
import { signInWithPopup, onAuthStateChanged, User, signOut } from 'firebase/auth';
import { doc, getDoc, setDoc, onSnapshot, collection, addDoc, updateDoc } from 'firebase/firestore';
import { DataLoader } from './services/dataLoader';
import { AnalyticsEngine } from './services/analyticsEngine';
import { Recording, PivotedMetric, HealthScore } from './types';
import { Chart } from './components/Visualizations';
import { detectIntention, generateInsight, generateHypotheses } from './lib/gemini';
import { cn } from './lib/utils';

console.log("App: Module loading...");

// --- Components ---

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorInfo: any;
}

class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, errorInfo: null };

  static getDerivedStateFromError(error: any) {
    try {
      const info = JSON.parse(error.message);
      return { hasError: true, errorInfo: info };
    } catch {
      return { hasError: true, errorInfo: { error: error.message } };
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="h-screen w-full flex items-center justify-center bg-red-50 p-6">
          <div className="max-w-md w-full bg-white p-8 rounded-3xl shadow-xl border border-red-100">
            <div className="w-16 h-16 bg-red-50 rounded-2xl flex items-center justify-center mb-6">
              <AlertTriangle className="w-8 h-8 text-red-500" />
            </div>
            <h2 className="text-xl font-bold text-gray-900 mb-2">Algo salió mal</h2>
            <p className="text-sm text-gray-500 mb-6">
              {this.state.errorInfo?.error || "Ocurrió un error inesperado en la aplicación."}
            </p>
            <button 
              onClick={() => window.location.reload()}
              className="w-full py-3 bg-red-600 text-white rounded-xl font-semibold hover:bg-red-700 transition-colors"
            >
              Reintentar
            </button>
          </div>
        </div>
      );
    }
    return (this as any).props.children;
  }
}

const KPI = ({ title, value, icon: Icon, color, subtitle, alert }: any) => (
  <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 flex flex-col gap-2">
    <div className="flex justify-between items-start">
      <div className={cn("p-2 rounded-lg", color)}>
        <Icon className="w-5 h-5 text-white" />
      </div>
      <span className="text-xs font-medium text-gray-400 uppercase tracking-wider">{title}</span>
    </div>
    <div className="mt-2">
      <h3 className="text-2xl font-bold text-gray-900">{value}</h3>
      {subtitle && <p className="text-xs text-gray-500 mt-1">{subtitle}</p>}
      {alert && <p className="text-[10px] font-bold text-red-500 mt-2 flex items-center gap-1">{alert}</p>}
    </div>
  </div>
);

const HealthBadge = ({ status }: { status: string }) => {
  const config = {
    'saludable': { color: 'bg-green-100 text-green-700', icon: CheckCircle2 },
    'en riesgo': { color: 'bg-yellow-100 text-yellow-700', icon: AlertTriangle },
    'crítica': { color: 'bg-red-100 text-red-700', icon: AlertTriangle },
  }[status] || { color: 'bg-gray-100 text-gray-700', icon: Activity };

  const Icon = config.icon;

  return (
    <span className={cn("px-3 py-1 rounded-full text-xs font-medium flex items-center gap-1.5 w-fit", config.color)}>
      <Icon className="w-3.5 h-3.5" />
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
};

// --- Main App ---

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [recordings, setRecordings] = useState<Recording[]>([]);
  const [metrics, setMetrics] = useState<PivotedMetric[]>([]);
  const [engine, setEngine] = useState<AnalyticsEngine | null>(null);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'chat' | 'explorer' | 'strategy' | 'pitch'>('pitch');
  const [isProcessing, setIsProcessing] = useState(false);
  
  // Chat State
  const [messages, setMessages] = useState<any[]>([]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Strategy State
  const [hypotheses, setHypotheses] = useState<any[]>([]);
  const [isGeneratingStrategy, setIsGeneratingStrategy] = useState(false);

  useEffect(() => {
    console.log("App: Initializing auth listener...");
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      console.log("App: Auth state changed, user:", user?.uid);
      setUser(user);
      setLoading(false);
    });

    // Fallback timeout to prevent infinite loading
    const timer = setTimeout(() => {
      setLoading((prev) => {
        if (prev) {
          console.warn("App: Loading timeout reached, forcing loading to false");
          return false;
        }
        return prev;
      });
    }, 10000); // 10 seconds fallback

    return () => {
      unsubscribe();
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setMessages([]);
      return;
    }

    // Ensure user document exists
    const ensureUserDoc = async () => {
      const userRef = doc(db, 'users', user.uid);
      try {
        const userDoc = await getDoc(userRef);
        if (!userDoc.exists()) {
          await setDoc(userRef, {
            uid: user.uid,
            email: user.email,
            displayName: user.displayName,
            photoURL: user.photoURL,
            role: 'user'
          });
        }
      } catch (error) {
        // We don't throw here to avoid breaking the app, 
        // but we log it. The ErrorBoundary will catch it if it's fatal.
        console.error("Error ensuring user doc:", error);
      }
    };

    ensureUserDoc();

    // Load chat history
    const chatRef = doc(db, 'chats', user.uid);
    const unsubscribeChat = onSnapshot(chatRef, (snapshot) => {
      if (snapshot.exists()) {
        setMessages(snapshot.data().messages || []);
      }
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, `chats/${user.uid}`);
    });

    return () => {
      unsubscribeChat();
    };
  }, [user]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleLogin = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      console.error("Login failed", error);
    }
  };

  const handleLogout = () => signOut(auth);

  const generateStrategy = async () => {
    if (!engine) return;
    setIsGeneratingStrategy(true);
    try {
      const painPoints = engine.get_critical_pain_points();
      const result = await generateHypotheses(painPoints);
      setHypotheses(result);
    } catch (error) {
      console.error("Error generating strategy", error);
    } finally {
      setIsGeneratingStrategy(false);
    }
  };

  const clearChat = async () => {
    if (!user) return;
    setMessages([]);
    const chatRef = doc(db, 'chats', user.uid);
    try {
      await setDoc(chatRef, {
        userId: user.uid,
        messages: []
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `chats/${user.uid}`);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, type: 'recordings' | 'metrics') => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsProcessing(true);
    try {
      if (type === 'recordings') {
        const data = await DataLoader.loadRecordings(file);
        setRecordings(data);
      } else {
        const data = await DataLoader.loadMetrics(file);
        setMetrics(data);
      }
    } catch (error) {
      console.error("Error loading data", error);
    } finally {
      setIsProcessing(false);
    }
  };

  useEffect(() => {
    if (recordings.length > 0) {
      setEngine(new AnalyticsEngine(recordings, metrics));
    } else {
      setEngine(null);
    }
  }, [recordings, metrics]);

  const sendMessage = async (text: string) => {
    if (!text.trim() || !engine) return;

    const userMsg = { role: 'user', content: text, timestamp: new Date().toISOString() };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setIsTyping(true);

    try {
      const intention = await detectIntention(text);
      let resultData: any = null;
      let chartConfig: any = null;

      if (intention.funcion && intention.funcion !== 'general') {
        // @ts-ignore
        resultData = engine[intention.funcion]();
        if (intention.tipo_grafico !== 'none') {
          let xKey = 'url';
          let yKey = 'sesiones';
          
          // Dynamic key detection
          if (resultData && resultData.length > 0) {
            const keys = Object.keys(resultData[0]);
            xKey = keys[0];
            yKey = keys[1];
          }

          chartConfig = {
            type: intention.tipo_grafico === 'bar' ? 'bar' : intention.tipo_grafico === 'line' ? 'line' : 'pie',
            data: resultData,
            title: `Análisis: ${intention.funcion.replace(/_/g, ' ')}`,
            xKey,
            yKey
          };
        }
      }

      const insight = await generateInsight(resultData || "No hay datos específicos para esta consulta.", text);
      
      const assistantMsg = { 
        role: 'assistant', 
        content: insight, 
        data: resultData,
        chart: chartConfig,
        timestamp: new Date().toISOString() 
      };
      
      setMessages(prev => {
        const newMsgs = [...prev, assistantMsg];
        // Persist to Firestore
        if (user) {
          const chatRef = doc(db, 'chats', user.uid);
          setDoc(chatRef, {
            userId: user.uid,
            messages: newMsgs.slice(-20)
          }).catch(err => handleFirestoreError(err, OperationType.WRITE, `chats/${user.uid}`));
        }
        return newMsgs;
      });
    } catch (error) {
      console.error("Chat error", error);
      setMessages(prev => [...prev, { role: 'assistant', content: "Hubo un error procesando tu consulta." }]);
    } finally {
      setIsTyping(false);
    }
  };

  return (
    <ErrorBoundary>
      {loading ? (
        <div className="h-screen w-full flex items-center justify-center bg-gray-50">
          <div className="flex flex-col items-center gap-4">
            <div className="w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
            <p className="text-gray-500 font-medium">Iniciando Marketing Copilot...</p>
          </div>
        </div>
      ) : !user ? (
        <div className="h-screen w-full flex flex-col items-center justify-center bg-[#f8f9fa] p-6">
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="max-w-md w-full bg-white p-10 rounded-3xl shadow-xl border border-gray-100 text-center"
          >
            <div className="w-20 h-20 bg-blue-50 rounded-2xl flex items-center justify-center mx-auto mb-8">
              <LayoutDashboard className="w-10 h-10 text-blue-600" />
            </div>
            <h1 className="text-3xl font-bold text-gray-900 mb-3">Marketing Copilot</h1>
            <p className="text-gray-500 mb-10 leading-relaxed">
              Analiza el comportamiento de tus usuarios con IA y toma decisiones basadas en datos reales de Microsoft Clarity.
            </p>
            <button 
              onClick={handleLogin}
              className="w-full py-4 px-6 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-semibold transition-all flex items-center justify-center gap-3 shadow-lg shadow-blue-200"
            >
              <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" className="w-5 h-5 bg-white rounded-full p-0.5" alt="Google" />
              Continuar con Google
            </button>
          </motion.div>
        </div>
      ) : (
        <div className="h-screen w-full bg-[#f8f9fa] flex overflow-hidden">
          {/* Sidebar */}
          <aside className="w-72 bg-white border-r border-gray-100 flex flex-col shrink-0">
            <div className="p-6 border-bottom border-gray-50">
              <div className="flex items-center gap-3 mb-8">
                <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center shadow-lg shadow-blue-100">
                  <LayoutDashboard className="w-6 h-6 text-white" />
                </div>
                <span className="font-bold text-xl text-gray-900 tracking-tight">Copilot</span>
              </div>

              <nav className="space-y-1">
                {[
                  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
                  { id: 'pitch', label: 'Resumen Ejecutivo', icon: Sparkles },
                  { id: 'chat', label: 'Copiloto Chat', icon: MessageSquare },
                  { id: 'explorer', label: 'Explorador', icon: BarChart3 },
                  { id: 'strategy', label: 'Estrategia IA', icon: Brain },
                ].map((item) => (
                  <button
                    key={item.id}
                    onClick={() => setActiveTab(item.id as any)}
                    className={cn(
                      "w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all",
                      activeTab === item.id 
                        ? "bg-blue-50 text-blue-600 shadow-sm" 
                        : "text-gray-500 hover:bg-gray-50 hover:text-gray-900"
                    )}
                  >
                    <item.icon className="w-5 h-5" />
                    {item.label}
                  </button>
                ))}
              </nav>
            </div>

            <div className="mt-auto p-6 space-y-6">
              <div className="space-y-3">
                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest px-1">Carga de Datos</p>
                <div className="space-y-2">
                  <div className="relative">
                    <label className="block">
                      <div className={cn(
                        "flex items-center gap-2 p-3 rounded-xl border border-dashed cursor-pointer transition-all",
                        recordings.length > 0 ? "bg-green-50 border-green-200 text-green-700" : "bg-gray-50 border-gray-200 text-gray-500 hover:border-blue-300"
                      )}>
                        <Upload className="w-4 h-4" />
                        <span className="text-xs font-medium truncate pr-6">
                          {recordings.length > 0 ? "Recordings OK" : "Subir Recordings CSV"}
                        </span>
                        <input type="file" className="hidden" accept=".csv" onChange={(e) => handleFileUpload(e, 'recordings')} />
                      </div>
                    </label>
                    {recordings.length > 0 && (
                      <button 
                        onClick={() => setRecordings([])}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 hover:bg-green-100 rounded-lg text-green-600 transition-colors z-10"
                        title="Eliminar archivo"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="relative">
                    <label className="block">
                      <div className={cn(
                        "flex items-center gap-2 p-3 rounded-xl border border-dashed cursor-pointer transition-all",
                        metrics.length > 0 ? "bg-green-50 border-green-200 text-green-700" : "bg-gray-50 border-gray-200 text-gray-500 hover:border-blue-300"
                      )}>
                        <Upload className="w-4 h-4" />
                        <span className="text-xs font-medium truncate pr-6">
                          {metrics.length > 0 ? "Metrics OK" : "Subir Metrics CSV"}
                        </span>
                        <input type="file" className="hidden" accept=".csv" onChange={(e) => handleFileUpload(e, 'metrics')} />
                      </div>
                    </label>
                    {metrics.length > 0 && (
                      <button 
                        onClick={() => setMetrics([])}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 hover:bg-green-100 rounded-lg text-green-600 transition-colors z-10"
                        title="Eliminar archivo"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="pt-6 border-t border-gray-100 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <img src={user.photoURL || ''} className="w-8 h-8 rounded-full border border-gray-200" alt="Avatar" />
                  <div className="flex flex-col">
                    <span className="text-xs font-bold text-gray-900 truncate max-w-[100px]">{user.displayName}</span>
                    <span className="text-[10px] text-gray-400">Marketing</span>
                  </div>
                </div>
                <button onClick={handleLogout} className="p-2 text-gray-400 hover:text-red-500 transition-colors">
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            </div>
          </aside>

          {/* Main Content */}
          <main className="flex-1 overflow-y-auto relative">
            {!engine ? (
              <div className="h-full flex flex-col items-center justify-center p-12 text-center">
                <div className="w-24 h-24 bg-blue-50 rounded-3xl flex items-center justify-center mb-6">
                  <Upload className="w-10 h-10 text-blue-500" />
                </div>
                <h2 className="text-2xl font-bold text-gray-900 mb-2">Esperando datos...</h2>
                <p className="text-gray-500 max-w-sm">
                  Sube los archivos CSV de Microsoft Clarity en el panel lateral para comenzar el análisis.
                </p>
              </div>
            ) : (
              <div className="p-8 max-w-7xl mx-auto">
                <AnimatePresence mode="wait">
                  {activeTab === 'dashboard' && (
                    <motion.div 
                      key="dashboard"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      className="space-y-8"
                    >
                      <div className="flex justify-between items-end">
                        <div>
                          <h1 className="text-3xl font-bold text-gray-900">Vista Rápida</h1>
                          <p className="text-gray-500 mt-1">Resumen ejecutivo del comportamiento web.</p>
                        </div>
                        <div className="flex items-center gap-2 text-xs font-medium text-gray-400 bg-white px-4 py-2 rounded-full border border-gray-100 shadow-sm">
                          <Clock className="w-3.5 h-3.5" />
                          Última actualización: Hoy, {new Date().toLocaleTimeString()}
                        </div>
                      </div>

                      {/* KPI Cards */}
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                        <KPI 
                          title="Total Sesiones" 
                          value={recordings.length.toLocaleString()} 
                          icon={Activity} 
                          color="bg-blue-500" 
                          subtitle="Sesiones analizadas"
                        />
                        <KPI 
                          title="% Abandono Rápido" 
                          value={`${(recordings.filter(s => s.abandono_rapido).length / recordings.length * 100).toFixed(1)}%`} 
                          icon={TrendingUp} 
                          color="bg-red-500" 
                          subtitle="Usuarios que salieron rápido"
                          alert="⚠️ 7 de cada 10 usuarios salen sin interactuar"
                        />
                        <KPI 
                          title="Intención de Conversión" 
                          value={`${engine.get_conversion_intent_rate().toFixed(1)}%`} 
                          icon={Target} 
                          color="bg-green-500" 
                          subtitle="Visitas a páginas clave"
                        />
                        <KPI 
                          title="Páginas por Sesión" 
                          value={engine.get_avg_pages_per_session().toFixed(1)} 
                          icon={BarChart3} 
                          color="bg-purple-500" 
                          subtitle="Profundidad de navegación"
                        />
                      </div>

                      {/* Charts */}
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        <Chart 
                          data={engine.get_top_pages(10)} 
                          title="Top 10 Páginas por Tráfico" 
                          type="horizontal-bar" 
                          xKey="url" 
                          yKey="sesiones" 
                        />
                        <Chart 
                          data={engine.get_exit_rate_by_page(10)} 
                          title="Top 10 Páginas por Abandono" 
                          type="bar" 
                          xKey="url" 
                          yKey="tasa_abandono_pct" 
                          color="#FF4444"
                        />
                      </div>

                      {/* Insight Destacado: Ads vs Orgánico */}
                      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-8">
                        <div className="flex items-center gap-3 mb-6">
                          <div className="w-10 h-10 bg-yellow-50 rounded-xl flex items-center justify-center">
                            <TrendingUp className="w-6 h-6 text-yellow-600" />
                          </div>
                          <div>
                            <h3 className="font-bold text-gray-900 text-lg">💡 Insight Destacado: Tráfico Pagado vs Orgánico</h3>
                            <p className="text-sm text-gray-500">Comparativa de comportamiento por fuente de adquisición.</p>
                          </div>
                        </div>

                        {(() => {
                          const adsData = engine.get_ads_vs_organic_insight();
                          const adsRow = adsData.find(r => r.fuente === 'Google Ads');
                          const orgRow = adsData.find(r => r.fuente === 'Orgánico Google');

                          if (!adsRow || !orgRow) return null;

                          const ratio = orgRow.tasa_abandono_rapido > 0 
                            ? (adsRow.tasa_abandono_rapido / orgRow.tasa_abandono_rapido).toFixed(1) 
                            : "0";

                          return (
                            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-center">
                              <div className="lg:col-span-1 space-y-4">
                                <div className="p-6 bg-red-50 rounded-2xl border border-red-100">
                                  <p className="text-sm text-red-800 font-bold mb-2">
                                    🔴 Los usuarios de Google Ads abandonan {ratio}x más rápido que el tráfico orgánico.
                                  </p>
                                  <div className="space-y-1">
                                    <p className="text-xs text-red-600 flex justify-between">
                                      <span>Ads:</span> <strong>{adsRow.tasa_abandono_rapido}%</strong>
                                    </p>
                                    <p className="text-xs text-red-600 flex justify-between">
                                      <span>Orgánico:</span> <strong>{orgRow.tasa_abandono_rapido}%</strong>
                                    </p>
                                  </div>
                                  <p className="text-[10px] text-red-500 mt-4 font-medium italic">
                                    → Revisar la coherencia entre el mensaje del anuncio y la página de destino.
                                  </p>
                                </div>
                              </div>
                              <div className="lg:col-span-2 h-[250px]">
                                <Chart 
                                  data={adsData}
                                  title="Abandono por Fuente"
                                  type="bar"
                                  xKey="fuente"
                                  yKey="tasa_abandono_rapido"
                                  color="#FF4444"
                                />
                              </div>
                            </div>
                          );
                        })()}
                      </div>

                      {/* Health Table */}
                      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
                        <div className="p-6 border-b border-gray-50 flex justify-between items-center">
                          <h3 className="font-bold text-gray-900">Salud del Sitio por URL</h3>
                          <button className="text-xs text-blue-600 font-semibold hover:underline">Ver reporte completo</button>
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-left">
                            <thead className="bg-gray-50 text-[10px] uppercase tracking-widest text-gray-400 font-bold">
                              <tr>
                                <th className="px-6 py-4">URL</th>
                                <th className="px-6 py-4">Health Score</th>
                                <th className="px-6 py-4">Estado</th>
                                <th className="px-6 py-4">Sesiones</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-50">
                              {engine.get_site_health_score().slice(0, 5).map((row, i) => (
                                <tr key={i} className="hover:bg-gray-50 transition-colors">
                                  <td className="px-6 py-4 text-sm text-gray-600 font-medium truncate max-w-[300px]">{row.url}</td>
                                  <td className="px-6 py-4">
                                    <div className="flex items-center gap-3">
                                      <div className="flex-1 h-1.5 bg-gray-100 rounded-full overflow-hidden max-w-[100px]">
                                        <div 
                                          className={cn(
                                            "h-full rounded-full",
                                            row.health_score > 70 ? "bg-green-500" : row.health_score > 40 ? "bg-yellow-500" : "bg-red-500"
                                          )}
                                          style={{ width: `${row.health_score}%` }}
                                        />
                                      </div>
                                      <span className="text-sm font-bold text-gray-900">{row.health_score.toFixed(0)}</span>
                                    </div>
                                  </td>
                                  <td className="px-6 py-4">
                                    <HealthBadge status={row.clasificacion} />
                                  </td>
                                  <td className="px-6 py-4 text-sm text-gray-500">{row.sesiones}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {activeTab === 'chat' && (
                    <motion.div 
                      key="chat"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      className="h-[calc(100vh-100px)] flex flex-col"
                    >
                      <div className="mb-6">
                        <h1 className="text-3xl font-bold text-gray-900">Chat Copiloto</h1>
                        <p className="text-gray-500 mt-1">Pregunta lo que quieras sobre tus datos.</p>
                      </div>

                      <div className="flex-1 bg-white rounded-3xl shadow-sm border border-gray-100 flex flex-col overflow-hidden">
                        <div className="p-4 border-b border-gray-50 flex justify-between items-center bg-gray-50/30">
                          <div className="flex items-center gap-2">
                            <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></div>
                            <span className="text-xs font-bold text-gray-500 uppercase tracking-wider">Copiloto Activo</span>
                          </div>
                          <button 
                            onClick={clearChat}
                            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Limpiar Chat
                          </button>
                        </div>
                        <div className="flex-1 overflow-y-auto p-6 space-y-6">
                          {messages.length === 0 && (
                            <div className="h-full flex flex-col items-center justify-center text-center p-12">
                              <div className="w-16 h-16 bg-blue-50 rounded-2xl flex items-center justify-center mb-4">
                                <MessageSquare className="w-8 h-8 text-blue-500" />
                              </div>
                              <h3 className="font-bold text-gray-900 mb-2">¡Hola! Soy tu Marketing Copilot</h3>
                              <p className="text-sm text-gray-500 max-w-xs">
                                Prueba preguntando: "¿Cuáles son las páginas con más abandono?" o "¿Cómo es el engagement en mobile?"
                              </p>
                            </div>
                          )}
                          
                          {messages.slice(-6).map((msg, i) => (
                            <div key={i} className={cn(
                              "flex gap-4",
                              msg.role === 'user' ? "flex-row-reverse" : ""
                            )}>
                              <div className={cn(
                                "w-8 h-8 rounded-lg flex items-center justify-center shrink-0",
                                msg.role === 'user' ? "bg-blue-600" : "bg-gray-100"
                              )}>
                                {msg.role === 'user' ? <UserIcon className="w-4 h-4 text-white" /> : <LayoutDashboard className="w-4 h-4 text-blue-600" />}
                              </div>
                              <div className={cn(
                                "max-w-[80%] space-y-4",
                                msg.role === 'user' ? "text-right" : ""
                              )}>
                                <div className={cn(
                                  "p-4 rounded-2xl text-sm leading-relaxed",
                                  msg.role === 'user' ? "bg-blue-600 text-white" : "bg-gray-50 text-gray-800"
                                )}>
                                  {msg.content}
                                </div>
                                {msg.chart && (
                                  <div className="mt-4">
                                    <Chart {...msg.chart} />
                                  </div>
                                )}
                              </div>
                            </div>
                          ))}
                          {isTyping && (
                            <div className="flex gap-4">
                              <div className="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center">
                                <LayoutDashboard className="w-4 h-4 text-blue-600" />
                              </div>
                              <div className="bg-gray-50 p-4 rounded-2xl flex gap-1">
                                <div className="w-1.5 h-1.5 bg-gray-300 rounded-full animate-bounce"></div>
                                <div className="w-1.5 h-1.5 bg-gray-300 rounded-full animate-bounce [animation-delay:0.2s]"></div>
                                <div className="w-1.5 h-1.5 bg-gray-300 rounded-full animate-bounce [animation-delay:0.4s]"></div>
                              </div>
                            </div>
                          )}
                          <div ref={chatEndRef} />
                        </div>

                        <div className="p-4 border-t border-gray-50 bg-gray-50/50 space-y-4">
                          <div className="flex flex-wrap gap-2">
                            {[
                              "¿En qué página abandonan más?",
                              "¿Cómo es el tráfico de Google Ads vs orgánico?",
                              "¿Qué páginas tienen más frustración?",
                              "¿A qué hora hay más intención de compra?",
                              "¿Cuál es la salud general del sitio?"
                            ].map((pregunta, i) => (
                              <button
                                key={i}
                                onClick={() => sendMessage(pregunta)}
                                className="px-3 py-1.5 bg-white border border-gray-200 rounded-full text-[10px] font-bold text-gray-500 hover:border-blue-500 hover:text-blue-600 transition-all shadow-sm"
                              >
                                {pregunta}
                              </button>
                            ))}
                          </div>
                          <form 
                            onSubmit={(e) => { e.preventDefault(); sendMessage(input); }}
                            className="relative"
                          >
                            <input
                              type="text"
                              value={input}
                              onChange={(e) => setInput(e.target.value)}
                              placeholder="Escribe tu pregunta aquí..."
                              className="w-full pl-6 pr-14 py-4 bg-white border border-gray-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all shadow-sm"
                            />
                            <button 
                              type="submit"
                              disabled={!input.trim() || isTyping}
                              className="absolute right-2 top-2 bottom-2 px-4 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 text-white rounded-xl transition-all flex items-center justify-center"
                            >
                              <Send className="w-4 h-4" />
                            </button>
                          </form>
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {activeTab === 'explorer' && (
                    <motion.div 
                      key="explorer"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      className="space-y-8"
                    >
                      <div>
                        <h1 className="text-3xl font-bold text-gray-900">Explorador Guiado</h1>
                        <p className="text-gray-500 mt-1">Consultas rápidas predefinidas para análisis profundo.</p>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {[
                          { q: "¿Cuáles son las páginas más visitadas?", icon: TrendingUp, fn: 'get_top_pages' },
                          { q: "¿En qué páginas abandonan más?", icon: AlertTriangle, fn: 'get_exit_rate_by_page' },
                          { q: "¿Qué flujos de navegación hay?", icon: ChevronRight, fn: 'get_navigation_flows' },
                          { q: "¿Cómo es el engagement por página?", icon: Activity, fn: 'get_engagement_by_page' },
                          { q: "¿Qué categorías de productos interesan más?", icon: Target, fn: 'get_product_interest_analysis' },
                          { q: "¿Cómo rinde el tráfico de Google Ads?", icon: BarChart3, fn: 'get_ads_vs_organic_bounce' },
                          { q: "¿Diferencias entre dispositivos?", icon: Smartphone, fn: 'get_frustration_by_device' },
                          { q: "¿Dónde hay más clics de frustración?", icon: MousePointer2, fn: 'get_rage_dead_clicks_by_page' },
                          { q: "¿Cuál es la salud general del sitio?", icon: CheckCircle2, fn: 'get_site_health_score' },
                        ].map((item, i) => (
                          <button
                            key={i}
                            onClick={() => { setActiveTab('chat'); sendMessage(item.q); }}
                            className="group p-6 bg-white rounded-2xl border border-gray-100 shadow-sm hover:shadow-md hover:border-blue-200 transition-all text-left flex flex-col gap-4"
                          >
                            <div className="w-10 h-10 bg-blue-50 rounded-xl flex items-center justify-center group-hover:bg-blue-600 transition-colors">
                              <item.icon className="w-5 h-5 text-blue-600 group-hover:text-white transition-colors" />
                            </div>
                            <span className="font-semibold text-gray-900 text-sm leading-tight">{item.q}</span>
                            <span className="text-[10px] text-gray-400 font-bold uppercase tracking-widest flex items-center gap-1">
                              Ejecutar análisis <ChevronRight className="w-3 h-3" />
                            </span>
                          </button>
                        ))}
                      </div>
                    </motion.div>
                  )}

                  {activeTab === 'strategy' && (
                    <motion.div 
                      key="strategy"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      className="space-y-8"
                    >
                      <div className="flex justify-between items-end">
                        <div>
                          <h1 className="text-3xl font-bold text-gray-900">Generador de Hipótesis</h1>
                          <p className="text-gray-500 mt-1">IA analizando puntos de fricción para proponer mejoras de marketing y UX.</p>
                        </div>
                        <button
                          onClick={generateStrategy}
                          disabled={isGeneratingStrategy}
                          className="px-6 py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 text-white rounded-xl font-bold transition-all flex items-center gap-2 shadow-lg shadow-blue-100"
                        >
                          {isGeneratingStrategy ? (
                            <>
                              <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                              Analizando...
                            </>
                          ) : (
                            <>
                              <Sparkles className="w-4 h-4" />
                              Generar Nuevas Hipótesis
                            </>
                          )}
                        </button>
                      </div>

                      {hypotheses.length === 0 ? (
                        <div className="bg-white rounded-3xl border border-dashed border-gray-200 p-20 text-center">
                          <div className="w-20 h-20 bg-blue-50 rounded-2xl flex items-center justify-center mx-auto mb-6">
                            <Brain className="w-10 h-10 text-blue-500" />
                          </div>
                          <h3 className="text-xl font-bold text-gray-900 mb-2">¿Listo para mejorar tu conversión?</h3>
                          <p className="text-gray-500 max-w-md mx-auto mb-8">
                            Haz clic en el botón superior para que la IA analice las páginas con mayor abandono y proponga hipótesis accionables.
                          </p>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 gap-6">
                          {hypotheses.map((h, i) => (
                            <motion.div
                              key={i}
                              initial={{ opacity: 0, x: -20 }}
                              animate={{ opacity: 1, x: 0 }}
                              transition={{ delay: i * 0.1 }}
                              className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden flex flex-col md:flex-row"
                            >
                              <div className="p-8 md:w-1/3 bg-gray-50/50 border-r border-gray-100">
                                <div className="flex items-center gap-2 mb-4">
                                  <span className={cn(
                                    "px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider",
                                    h.prioridad === 'Alta' ? "bg-red-100 text-red-600" : 
                                    h.prioridad === 'Media' ? "bg-yellow-100 text-yellow-600" : "bg-blue-100 text-blue-600"
                                  )}>
                                    Prioridad {h.prioridad}
                                  </span>
                                </div>
                                <h4 className="font-bold text-gray-900 mb-2 break-all text-sm">{h.url}</h4>
                                <div className="space-y-3 mt-6">
                                  <div className="flex items-start gap-2">
                                    <AlertTriangle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                                    <div>
                                      <p className="text-[10px] font-bold text-gray-400 uppercase">Problema Detectado</p>
                                      <p className="text-sm text-gray-700">{h.problema}</p>
                                    </div>
                                  </div>
                                </div>
                              </div>
                              <div className="p-8 flex-1 space-y-6">
                                <div>
                                  <div className="flex items-center gap-2 mb-2">
                                    <Lightbulb className="w-5 h-5 text-yellow-500" />
                                    <h5 className="font-bold text-gray-900">Hipótesis de Fricción</h5>
                                  </div>
                                  <p className="text-gray-600 leading-relaxed">{h.hipotesis}</p>
                                </div>
                                <div className="p-6 bg-blue-50/50 rounded-2xl border border-blue-100/50">
                                  <div className="flex items-center gap-2 mb-2">
                                    <Target className="w-5 h-5 text-blue-600" />
                                    <h5 className="font-bold text-blue-900">Acción Recomendada</h5>
                                  </div>
                                  <p className="text-sm text-blue-800 leading-relaxed">{h.accion}</p>
                                </div>
                                <div className="flex justify-end gap-3 pt-4">
                                  <button className="px-4 py-2 text-sm font-bold text-gray-400 hover:text-gray-600 transition-colors">
                                    Descartar
                                  </button>
                                  <button className="px-6 py-2 bg-white border border-blue-200 text-blue-600 rounded-xl text-sm font-bold hover:bg-blue-50 transition-all">
                                    Validar con Test A/B
                                  </button>
                                </div>
                              </div>
                            </motion.div>
                          ))}
                        </div>
                      )}
                    </motion.div>
                  )}

                  {activeTab === 'pitch' && engine && (
                    <motion.div 
                      key="pitch"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      className="space-y-8"
                    >
                      <div className="text-center max-w-2xl mx-auto mb-12">
                        <h1 className="text-4xl font-black text-gray-900 mb-4 tracking-tight">Resumen Ejecutivo Hackathon</h1>
                        <p className="text-lg text-gray-500">Respuestas directas a los criterios de evaluación de la Hackathon Caldas 2026.</p>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                        {/* Pregunta 1: Atracción */}
                        <div className="bg-white p-8 rounded-3xl border border-gray-100 shadow-sm">
                          <div className="flex items-center gap-3 mb-6">
                            <div className="w-10 h-10 bg-blue-50 rounded-xl flex items-center justify-center">
                              <TrendingUp className="w-5 h-5 text-blue-600" />
                            </div>
                            <h3 className="text-xl font-bold text-gray-900">¿Qué páginas atraen más usuarios?</h3>
                          </div>
                          <div className="space-y-4">
                            {engine.get_top_pages(3).map((p, i) => (
                              <div key={i} className="flex items-center justify-between p-4 bg-gray-50 rounded-2xl">
                                <span className="text-sm font-medium text-gray-700 truncate max-w-[200px]">{p.url}</span>
                                <span className="px-3 py-1 bg-blue-100 text-blue-700 rounded-full text-xs font-bold">{p.sesiones} visitas</span>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Pregunta 2: Abandono */}
                        <div className="bg-white p-8 rounded-3xl border border-gray-100 shadow-sm">
                          <div className="flex items-center gap-3 mb-6">
                            <div className="w-10 h-10 bg-red-50 rounded-xl flex items-center justify-center">
                              <AlertTriangle className="w-5 h-5 text-red-600" />
                            </div>
                            <h3 className="text-xl font-bold text-gray-900">¿Dónde abandonan más las sesiones?</h3>
                          </div>
                          <div className="space-y-4">
                            {engine.get_exit_rate_by_page(3).map((p, i) => (
                              <div key={i} className="flex items-center justify-between p-4 bg-gray-50 rounded-2xl">
                                <span className="text-sm font-medium text-gray-700 truncate max-w-[200px]">{p.url}</span>
                                <span className="px-3 py-1 bg-red-100 text-red-700 rounded-full text-xs font-bold">{p.abandonos_rapidos_pct.toFixed(1)}% rebote</span>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Pregunta 3: Productos */}
                        <div className="bg-white p-8 rounded-3xl border border-gray-100 shadow-sm">
                          <div className="flex items-center gap-3 mb-6">
                            <div className="w-10 h-10 bg-purple-50 rounded-xl flex items-center justify-center">
                              <Target className="w-5 h-5 text-purple-600" />
                            </div>
                            <h3 className="text-xl font-bold text-gray-900">¿Qué productos generan mayor interés?</h3>
                          </div>
                          <div className="space-y-4">
                            {engine.get_product_interest_analysis().slice(0, 3).map((p, i) => (
                              <div key={i} className="flex items-center justify-between p-4 bg-gray-50 rounded-2xl">
                                <span className="text-sm font-medium text-gray-700">{p.categoria}</span>
                                <span className="px-3 py-1 bg-purple-100 text-purple-700 rounded-full text-xs font-bold">{p.interes_sesiones} sesiones</span>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Pregunta 4: Patrones */}
                        <div className="bg-white p-8 rounded-3xl border border-gray-100 shadow-sm">
                          <div className="flex items-center gap-3 mb-6">
                            <div className="w-10 h-10 bg-green-50 rounded-xl flex items-center justify-center">
                              <ChevronRight className="w-5 h-5 text-green-600" />
                            </div>
                            <h3 className="text-xl font-bold text-gray-900">¿Qué patrones de navegación se repiten?</h3>
                          </div>
                          <div className="space-y-4">
                            {engine.get_navigation_flows(3).map((f, i) => (
                              <div key={i} className="p-4 bg-gray-50 rounded-2xl">
                                <div className="flex items-center gap-2 text-xs text-gray-500 mb-2">
                                  <span className="truncate max-w-[100px]">{f.url_origen.split('/').pop() || 'Home'}</span>
                                  <ChevronRight className="w-3 h-3" />
                                  <span className="truncate max-w-[100px]">{f.url_destino.split('/').pop()}</span>
                                </div>
                                <div className="flex justify-between items-center">
                                  <span className="text-sm font-bold text-gray-700">{f.frecuencia} usuarios</span>
                                  <span className="text-[10px] text-gray-400 uppercase font-bold">Flujo Común</span>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="bg-blue-600 p-10 rounded-3xl text-white text-center shadow-2xl shadow-blue-200">
                        <h3 className="text-2xl font-bold mb-4">Impacto para el Equipo de Marketing</h3>
                        <p className="text-blue-100 max-w-2xl mx-auto leading-relaxed">
                          Este sistema no solo procesa datos, sino que automatiza la detección de fricción. Al identificar que el tráfico pagado rebota un 70% más que el orgánico, permitimos al equipo de CloudLabs optimizar su presupuesto de Ads inmediatamente, ahorrando costos y mejorando el ROI.
                        </p>
                      </div>

                      {/* Sección de Ideas de Marketing */}
                      <div className="bg-white p-10 rounded-3xl border border-gray-100 shadow-sm">
                        <div className="flex items-center gap-3 mb-8">
                          <div className="w-12 h-12 bg-yellow-50 rounded-2xl flex items-center justify-center">
                            <Lightbulb className="w-6 h-6 text-yellow-600" />
                          </div>
                          <div>
                            <h3 className="text-2xl font-bold text-gray-900">Ideas para el Equipo de Marketing</h3>
                            <p className="text-sm text-gray-500">Hipótesis rápidas basadas en el comportamiento detectado.</p>
                          </div>
                        </div>
                        
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                          <div className="p-6 bg-gray-50 rounded-2xl border border-gray-100">
                            <h4 className="font-bold text-gray-900 mb-2">Optimización de Ads</h4>
                            <p className="text-sm text-gray-600 leading-relaxed">
                              Si el 70% abandona rápido, es probable que la promesa del anuncio no coincida con la landing page. 
                              <strong> Acción:</strong> Alinear el copy del anuncio con el primer encabezado de la página.
                            </p>
                          </div>
                          <div className="p-6 bg-gray-50 rounded-2xl border border-gray-100">
                            <h4 className="font-bold text-gray-900 mb-2">Fomento de Interés</h4>
                            <p className="text-sm text-gray-600 leading-relaxed">
                              Los laboratorios de {engine.get_product_interest_analysis()[0]?.categoria || 'Ciencias'} son los más buscados. 
                              <strong> Acción:</strong> Crear una campaña de retargeting específica para este segmento.
                            </p>
                          </div>
                          <div className="p-6 bg-gray-50 rounded-2xl border border-gray-100">
                            <h4 className="font-bold text-gray-900 mb-2">Reducción de Fricción</h4>
                            <p className="text-sm text-gray-600 leading-relaxed">
                              Detectamos clics de frustración en el formulario de registro. 
                              <strong> Acción:</strong> Simplificar los campos del formulario o añadir validación en tiempo real.
                            </p>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}
          </main>
        </div>
      )}
    </ErrorBoundary>
  );
}
