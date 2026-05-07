/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Lock, 
  ChevronRight, 
  TrendingUp, 
  History, 
  Target, 
  Zap, 
  Activity,
  Trophy,
  AlertCircle,
  Clock,
  Circle,
  Settings,
  Plus,
  ShieldAlert,
  Trash2,
  Users,
  Eye,
  EyeOff,
  LogOut,
  RefreshCw
} from 'lucide-react';
import { cn } from '@/src/lib/utils';
import { supabase } from '@/src/lib/supabase';

// --- Types ---
interface WinGoResult {
  issueNumber: string;
  number: string;
  color?: string;
  premium?: string;
}

interface Prediction {
  period: string;
  prediction: 'BIG' | 'SMALL';
  actual?: 'BIG' | 'SMALL';
  number?: number;
  status: 'WIN' | 'LOSS' | 'PENDING';
  confidence: number;
}

interface Stats {
  wins: number;
  losses: number;
  streak: number;
  accuracy: number;
  total: number;
}

// --- Constants ---
const API_URL = 'https://mastermindteam.top/api/wingo/30s.json';
const PASSWORD = 'MMT';
const REFRESH_RATE = 3000; // 3 seconds

export default function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [showAdminLogin, setShowAdminLogin] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [isDomainLocked, setIsDomainLocked] = useState(false);
  
  // Admin State
  const [adminKeys, setAdminKeys] = useState<any[]>([]);
  const [newKeyData, setNewKeyData] = useState({
    key: '',
    devices: '1',
    duration: '1_day'
  });
  const [isGenerating, setIsGenerating] = useState(false);
  const [results, setResults] = useState<WinGoResult[]>([]);
  const [predictions, setPredictions] = useState<Prediction[]>([]);
  const [currentPrediction, setCurrentPrediction] = useState<Prediction | null>(null);
  const [countdown, setCountdown] = useState(30);
  const [activeTab, setActiveTab] = useState<'predictions' | 'history'>('predictions');
  const [stats, setStats] = useState<Stats>({ wins: 0, losses: 0, streak: 0, accuracy: 0, total: 0 });

  // --- Security & Protection ---
  useEffect(() => {
    // 1. Domain Lock Check
    const allowedDomains = [
      'ais-dev-4hrxysvuglnoux5hbex7o7-734497400783.asia-east1.run.app',
      'ais-pre-4hrxysvuglnoux5hbex7o7-734497400783.asia-east1.run.app',
      'localhost',
      '127.0.0.1'
    ];
    
    // Check if current hostname is allowed
    const isAllowed = allowedDomains.some(domain => window.location.hostname.includes(domain));
    if (!isAllowed) {
      setIsDomainLocked(true);
    }

    // 2. Block Right Click
    const handleContextMenu = (e: MouseEvent) => e.preventDefault();
    document.addEventListener('contextmenu', handleContextMenu);

    // 3. Block Developer Tools (F12, Ctrl+U, Ctrl+Shift+I/J)
    const handleKeyDown = (e: KeyboardEvent) => {
      // Disable F12
      if (e.key === 'F12') {
        e.preventDefault();
        return false;
      }
      // Disable Ctrl+Shift+I (Inspect)
      if (e.ctrlKey && e.shiftKey && e.key === 'I') {
        e.preventDefault();
        return false;
      }
      // Disable Ctrl+Shift+J (Console)
      if (e.ctrlKey && e.shiftKey && e.key === 'J') {
        e.preventDefault();
        return false;
      }
      // Disable Ctrl+U (View Source)
      if (e.ctrlKey && e.key === 'U') {
        e.preventDefault();
        return false;
      }
    };
    document.addEventListener('keydown', handleKeyDown);

    // 4. Hash-based Admin Trigger (link/#admin)
    const checkHash = () => {
      if (window.location.hash === '#admin') {
        setShowAdminLogin(true);
      } else {
        setShowAdminLogin(false);
      }
    };
    window.addEventListener('hashchange', checkHash);
    checkHash(); // Initial check

    // 5. Console clearing trap
    const clear = setInterval(() => {
      console.clear();
      console.log('%cVERSION-X TEAM SECURITY ACTIVE', 'color: red; font-size: 30px; font-weight: bold;');
    }, 2000);

    return () => {
      document.removeEventListener('contextmenu', handleContextMenu);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('hashchange', checkHash);
      clearInterval(clear);
    };
  }, []);

  // --- Logic Helpers ---
  const getBigSmall = (num: number) => num >= 5 ? 'BIG' : 'SMALL';
  const getColor = (num: number) => {
    if ([1, 3, 7, 9].includes(num)) return 'text-emerald-400';
    if ([2, 4, 6, 8].includes(num)) return 'text-rose-500';
    return 'text-violet-500';
  };

  const getDotColor = (num: number) => {
    if ([1, 3, 7, 9].includes(num)) return 'bg-emerald-400';
    if ([2, 4, 6, 8].includes(num)) return 'bg-rose-500';
    return 'bg-violet-500';
  };

  const generatePrediction = useCallback((history: WinGoResult[]) => {
    if (history.length < 5) return { prediction: (Math.random() > 0.5 ? 'BIG' : 'SMALL') as 'BIG' | 'SMALL', confidence: 50 };

    const last10 = history.slice(0, 10).map(r => parseInt(r.number));
    const bigs = last10.filter(n => n >= 5).length;
    const smalls = last10.length - bigs;

    // Simplified pattern matching
    let prediction: 'BIG' | 'SMALL' = 'BIG';
    let confidence = 50;

    if (bigs >= 7) {
      prediction = 'SMALL';
      confidence = 75;
    } else if (smalls >= 7) {
      prediction = 'BIG';
      confidence = 75;
    } else {
      // Trend following
      const lastOutcome = getBigSmall(parseInt(history[0].number));
      prediction = lastOutcome === 'BIG' ? 'SMALL' : 'BIG'; // Simple reverse trend
      confidence = 60 + Math.floor(Math.random() * 15);
    }

    return { prediction, confidence };
  }, []);

  const lastProcessedIssue = React.useRef<string | null>(null);

  const fetchData = useCallback(async () => {
    try {
      const response = await fetch(`${API_URL}?t=${Date.now()}`);
      const data = await response.json();
      
      if (data.Toms_Api_Status === 'Success' && data.data?.list) {
        const list = data.data.list as WinGoResult[];
        if (list.length === 0) return;

        const latest = list[0];
        const lastIssue = latest.issueNumber;
        
        setResults(list.slice(0, 50));

        // If this is a new period or first load
        if (lastProcessedIssue.current !== lastIssue) {
          
          // 1. Resolve the previous prediction if it exists and matches the new result
          if (currentPrediction && currentPrediction.period === lastIssue) {
            const actual = getBigSmall(parseInt(latest.number));
            const isWin = currentPrediction.prediction === actual;
            
            const updatedPrediction: Prediction = {
              ...currentPrediction,
              actual,
              number: parseInt(latest.number),
              status: isWin ? 'WIN' : 'LOSS'
            };

            setPredictions(prevPreds => [updatedPrediction, ...prevPreds].slice(0, 50));
            
            setStats(prevStats => {
              const newTotal = prevStats.total + 1;
              const newWins = isWin ? prevStats.wins + 1 : prevStats.wins;
              const newLosses = isWin ? prevStats.losses : prevStats.losses + 1;
              const newStreak = isWin ? prevStats.streak + 1 : 0;
              return {
                total: newTotal,
                wins: newWins,
                losses: newLosses,
                streak: newStreak,
                accuracy: Math.round((newWins / newTotal) * 100)
              };
            });
          }

          // 2. Generate next prediction
          const nextPeriod = String(BigInt(lastIssue) + 1n);
          const { prediction, confidence } = generatePrediction(list);
          
          lastProcessedIssue.current = lastIssue;
          
          setCurrentPrediction({
            period: nextPeriod,
            prediction,
            status: 'PENDING',
            confidence
          });

          setCountdown(30);
        }
      }
    } catch (err) {
      console.error('Fetch error:', err);
    }
  }, [currentPrediction, generatePrediction]);

  // --- Effects ---
  useEffect(() => {
    if (!isAuthenticated) return;
    
    fetchData();
    const interval = setInterval(fetchData, REFRESH_RATE);
    return () => clearInterval(interval);
  }, [isAuthenticated, fetchData]);

  useEffect(() => {
    if (!isAuthenticated) return;
    
    const timer = setInterval(() => {
      setCountdown(c => (c > 0 ? c - 1 : 30));
    }, 1000);
    return () => clearInterval(timer);
  }, [isAuthenticated]);

  // --- Handlers ---
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) return;

    setIsVerifying(true);
    setError('');

    try {
      // 1. Check Hardcoded Fallback First (Admin Access)
      if (password === PASSWORD) {
        setIsAdmin(true);
        setIsAuthenticated(true);
        setIsVerifying(false);
        return;
      }

      // 2. Check Admin Portal Access
      if (showAdminLogin) {
        if (password === '#ff00ff') { // Updated Admin Password
          setIsAdmin(true);
          setIsAuthenticated(true);
          setError('');
        } else {
          setError('Invalid Admin Credentials');
        }
        setIsVerifying(false);
        return;
      }

      // 3. Check Supabase 'vip_keys' table
      const { data, error: sbError } = await supabase
        .from('vip_keys')
        .select('*')
        .eq('key', password)
        .single();

      if (data && !sbError) {
        if (data.status === 'blocked') {
          setError('This Key has been BlockED');
        } else if (new Date(data.expires_at) < new Date()) {
          setError('This Key has EXPIRED');
        } else if (data.current_devices >= data.device_limit) {
          setError('Device Limit Reached!');
        } else {
          // Update device count (simple simulation for this demo)
          await supabase
            .from('vip_keys')
            .update({ current_devices: (data.current_devices || 0) + 1 })
            .eq('id', data.id);
            
          setIsAuthenticated(true);
        }
      } else {
        setError('Invalid VIP Key');
      }
    } catch (err) {
      // If table doesn't exist or DB is down, allow 'MMT' only
      if (password === PASSWORD) {
        setIsAuthenticated(true);
      } else {
        setError('Verification System Offline - Contact Developer');
      }
    } finally {
      setIsVerifying(false);
    }
  };

  // --- Admin Logic ---
  const fetchAllKeys = useCallback(async () => {
    const { data, error } = await supabase
      .from('vip_keys')
      .select('*')
      .order('created_at', { ascending: false });
    if (data && !error) setAdminKeys(data);
  }, []);

  const generateKey = async () => {
    if (!newKeyData.key) return;
    setIsGenerating(true);
    
    const now = new Date();
    const expiresAt = new Date();
    
    switch (newKeyData.duration) {
      case '1_hour': expiresAt.setHours(now.getHours() + 1); break;
      case '1_day': expiresAt.setDate(now.getDate() + 1); break;
      case '3_days': expiresAt.setDate(now.getDate() + 3); break;
      case '1_week': expiresAt.setDate(now.getDate() + 7); break;
      case '1_month': expiresAt.setMonth(now.getMonth() + 1); break;
    }

    const { error } = await supabase
      .from('vip_keys')
      .insert([{
        key: newKeyData.key,
        device_limit: parseInt(newKeyData.devices),
        duration_type: newKeyData.duration,
        expires_at: expiresAt.toISOString(),
        status: 'active'
      }]);

    if (!error) {
      setNewKeyData({ ...newKeyData, key: '' });
      fetchAllKeys();
    } else {
      alert('Error creating key: ' + error.message);
    }
    setIsGenerating(false);
  };

  const toggleBlockKey = async (id: string, currentStatus: string) => {
    const newStatus = currentStatus === 'active' ? 'blocked' : 'active';
    await supabase
      .from('vip_keys')
      .update({ status: newStatus })
      .eq('id', id);
    fetchAllKeys();
  };

  const deleteKey = async (id: string) => {
    if (!confirm('Are you sure you want to delete this key?')) return;
    await supabase
      .from('vip_keys')
      .delete()
      .eq('id', id);
    fetchAllKeys();
  };

  useEffect(() => {
    if (isAdmin) fetchAllKeys();
  }, [isAdmin, fetchAllKeys]);

  if (isDomainLocked) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center p-6 text-center">
        <motion.div 
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="max-w-md space-y-6"
        >
          <div className="w-20 h-20 bg-rose-500/10 border border-rose-500/20 rounded-full flex items-center justify-center mx-auto">
            <ShieldAlert className="w-10 h-10 text-rose-500" />
          </div>
          <h1 className="text-3xl font-black text-white italic tracking-tighter">LICENSE EXPIRED</h1>
          <p className="text-white/40 text-sm leading-relaxed uppercase tracking-widest font-bold">
            This domain ( {window.location.hostname} ) is not authorized to run VERSION-X TEAM software. Please contact the developer to renew your license.
          </p>
          <div className="pt-4">
            <a 
              href="https://t.me/ERROR_404_SYSTEM" 
              className="inline-block bg-white text-black px-8 py-3 rounded-xl font-black text-xs uppercase tracking-widest hover:bg-rose-500 hover:text-white transition-all shadow-xl shadow-white/5"
            >
              Contact Developer
            </a>
          </div>
          <p className="text-[10px] text-white/10 uppercase tracking-[0.5em] pt-8">Security System v4.0.1</p>
        </motion.div>
      </div>
    );
  }

  // --- Rendering ---
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-[#050505] flex items-center justify-center p-4 font-sans selection:bg-cyan-500/30">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md bg-[#0a0a0a] border-2 border-cyan-500/50 rounded-2xl p-8 shadow-[0_0_50px_rgba(6,182,212,0.15)]"
        >
          <div className="text-center mb-8">
            <div className={`inline-flex items-center justify-center w-16 h-16 ${showAdminLogin ? 'bg-amber-500/10 border-amber-500/20' : 'bg-cyan-500/10 border-cyan-500/20'} rounded-full mb-4 border`}>
              {showAdminLogin ? <Settings className="w-8 h-8 text-amber-500" /> : <Lock className="w-8 h-8 text-cyan-500" />}
            </div>
            <h1 className="text-2xl font-bold text-white tracking-tight sm:text-3xl">VERSION -X TEAM</h1>
            <p className={`mt-2 text-sm uppercase tracking-widest font-medium ${showAdminLogin ? 'text-amber-500/60' : 'text-cyan-500/60'}`}>
              {showAdminLogin ? 'ADMIN PORTAL' : 'VIP ACCESS REQUIRED'}
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-6">
            <div className="space-y-2">
              <input
                type={showAdminLogin ? "password" : "text"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={showAdminLogin ? "Enter Admin Password" : "Enter VIP Key"}
                className={`w-full bg-black border border-white/10 rounded-xl px-4 py-4 text-center text-white text-lg font-bold tracking-wider focus:outline-none transition-colors placeholder:text-white/20 ${showAdminLogin ? 'focus:border-amber-500' : 'focus:border-cyan-500'}`}
                autoFocus
              />
              <AnimatePresence>
                {error && (
                  <motion.p 
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="text-rose-500 text-sm text-center flex items-center justify-center gap-1.5"
                  >
                    <AlertCircle className="w-4 h-4" />
                    {error}
                  </motion.p>
                )}
              </AnimatePresence>
            </div>

            <button 
              type="submit"
              disabled={isVerifying}
              className={`w-full ${showAdminLogin ? 'bg-amber-500 hover:bg-amber-400' : 'bg-cyan-500 hover:bg-cyan-400'} disabled:opacity-50 disabled:cursor-not-allowed text-black font-black py-4 rounded-xl transition-all active:scale-[0.98] shadow-lg uppercase tracking-widest text-sm flex items-center justify-center gap-2`}
            >
              {isVerifying ? (
                <>
                  <div className="w-4 h-4 border-2 border-black/30 border-t-black rounded-full animate-spin" />
                  Verifying...
                </>
              ) : (
                'Unlock Access'
              )}
            </button>
          </form>

          <div className="mt-8 flex flex-col gap-4">
            {!showAdminLogin && (
              <div className="grid grid-cols-2 gap-4">
                <a 
                  href="https://t.me/ERROR_404_SYSTEM" 
                  target="_blank" 
                  rel="noreferrer"
                  className="flex items-center justify-center gap-2 bg-white/5 hover:bg-white/10 text-white/70 py-3 rounded-xl border border-white/10 transition-colors text-[10px] font-black uppercase tracking-widest"
                >
                  Contact Dev
                </a>
                <a 
                  href="https://t.me/VERSION_X_COMMUNITY" 
                  target="_blank" 
                  rel="noreferrer"
                  className="flex items-center justify-center gap-2 bg-white/5 hover:bg-white/10 text-white/70 py-3 rounded-xl border border-white/10 transition-colors text-[10px] font-black uppercase tracking-widest"
                >
                  Join Telegram
                </a>
              </div>
            )}
          </div>

          <p className="text-center mt-8 text-white/20 text-[10px] uppercase tracking-widest">
            Licensed to VERSION -X TEAM
          </p>
        </motion.div>
      </div>
    );
  }

  if (isAdmin) {
    return (
      <div className="min-h-screen bg-[#050505] text-white font-sans p-6">
        <header className="max-w-4xl mx-auto flex items-center justify-between mb-8 border-b border-white/10 pb-6">
          <div className="flex items-center gap-3">
            <Settings className="w-8 h-8 text-amber-500" />
            <div>
              <h1 className="text-xl font-black italic">ADMIN PANEL</h1>
              <p className="text-[10px] text-amber-500 font-bold uppercase tracking-widest">VERSION -X VIP MANAGER</p>
            </div>
          </div>
          <button 
            onClick={() => { setIsAdmin(false); setIsAuthenticated(false); }}
            className="flex items-center gap-2 bg-rose-500/10 text-rose-500 px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-widest border border-rose-500/20"
          >
            <LogOut className="w-4 h-4" /> Exit
          </button>
        </header>

        <main className="max-w-4xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="md:col-span-1 space-y-6">
            <div className="bg-[#0a0a0a] border border-white/5 rounded-2xl p-6 space-y-4">
              <h3 className="text-xs font-black uppercase tracking-[0.2em] text-white/40 flex items-center gap-2">
                <Plus className="w-4 h-4" /> Generate VIP Key
              </h3>
              
              <div className="space-y-4">
                <div className="space-y-1">
                  <label className="text-[10px] text-white/40 font-bold uppercase">Secret Key Name</label>
                  <input 
                    type="text"
                    value={newKeyData.key}
                    onChange={(e) => setNewKeyData({...newKeyData, key: e.target.value})}
                    placeholder="e.g. VIP_USER_99"
                    className="w-full bg-black border border-white/10 rounded-xl px-4 py-3 text-sm focus:border-amber-500 outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] text-white/40 font-bold uppercase">Device Limit</label>
                  <select 
                    value={newKeyData.devices}
                    onChange={(e) => setNewKeyData({...newKeyData, devices: e.target.value})}
                    className="w-full bg-black border border-white/10 rounded-xl px-4 py-3 text-sm focus:border-amber-500 outline-none"
                  >
                    <option value="1">1 Device</option>
                    <option value="3">3 Devices</option>
                    <option value="5">5 Devices</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] text-white/40 font-bold uppercase">Duration</label>
                  <select 
                    value={newKeyData.duration}
                    onChange={(e) => setNewKeyData({...newKeyData, duration: e.target.value})}
                    className="w-full bg-black border border-white/10 rounded-xl px-4 py-3 text-sm focus:border-amber-500 outline-none"
                  >
                    <option value="1_hour">1 Hour</option>
                    <option value="1_day">1 Day</option>
                    <option value="3_days">3 Days</option>
                    <option value="1_week">1 Week</option>
                    <option value="1_month">1 Month</option>
                  </select>
                </div>

                <button 
                  onClick={generateKey}
                  disabled={isGenerating}
                  className="w-full bg-amber-500 text-black font-black py-4 rounded-xl uppercase tracking-widest text-xs hover:bg-amber-400 transition-all flex items-center justify-center gap-2"
                >
                  {isGenerating ? <RefreshCw className="w-4 h-4 animate-spin" /> : 'Create VIP Key'}
                </button>
              </div>
            </div>
          </div>

          <div className="md:col-span-2 space-y-6">
            <div className="bg-[#0a0a0a] border border-white/5 rounded-2xl overflow-hidden min-h-[500px]">
              <div className="p-6 border-b border-white/5 flex items-center justify-between">
                <h3 className="text-xs font-black uppercase tracking-[0.2em] text-white/40">Active VIP Keys</h3>
                <button onClick={fetchAllKeys} className="text-white/20 hover:text-white/60"><RefreshCw className="w-4 h-4" /></button>
              </div>
              
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="bg-white/5 text-[10px] font-black uppercase text-white/40 tracking-widest">
                    <tr>
                      <th className="px-6 py-4 italic">VIP Key</th>
                      <th className="px-6 py-4">Expiry</th>
                      <th className="px-6 py-4">Limit</th>
                      <th className="px-6 py-4">Status</th>
                      <th className="px-6 py-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {adminKeys.map((k) => (
                      <tr key={k.id} className="hover:bg-white/[0.02]">
                        <td className="px-6 py-4 font-mono text-sm text-amber-500">{k.key}</td>
                        <td className="px-6 py-4 text-[10px] text-white/40">
                          {new Date(k.expires_at).toLocaleDateString()}
                        </td>
                        <td className="px-6 py-4">
                          <span className="flex items-center gap-1 text-[10px] font-bold">
                            <Users className="w-3 h-3" /> {k.current_devices}/{k.device_limit}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          <span className={`text-[9px] font-black uppercase px-2 py-1 rounded-md ${k.status === 'blocked' ? 'bg-rose-500/20 text-rose-500' : 'bg-emerald-500/20 text-emerald-500'}`}>
                            {k.status}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button 
                              onClick={() => toggleBlockKey(k.id, k.status)}
                              className={`p-2 rounded-lg border ${k.status === 'blocked' ? 'border-emerald-500/20 text-emerald-500' : 'border-amber-500/20 text-amber-500'} hover:bg-white/5 transition-colors`}
                            >
                              {k.status === 'blocked' ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                            </button>
                            <button 
                              onClick={() => deleteKey(k.id)}
                              className="p-2 rounded-lg border border-rose-500/20 text-rose-500 hover:bg-white/5 transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {adminKeys.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-20 text-center text-white/20 uppercase tracking-widest text-xs italic font-bold">No Keys Generated Yet</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#050505] text-white font-sans selection:bg-cyan-500/30">
      {/* Header */}
      <header className="sticky top-0 z-50 bg-[#050505]/80 backdrop-blur-xl border-b border-white/5 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-cyan-500 rounded-lg flex items-center justify-center shadow-lg shadow-cyan-500/20">
            <Zap className="w-5 h-5 text-black fill-current" />
          </div>
          <div>
            <h2 className="text-sm font-black tracking-tighter leading-none italic">VERSION -X TEAM</h2>
            <p className="text-[10px] text-cyan-500 font-bold uppercase tracking-tighter">WinGo 30S Mod v4.0</p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 bg-white/5 rounded-full px-3 py-1 border border-white/10">
            <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
            <span className="text-[10px] font-bold text-white/60 uppercase tracking-widest">Server Active</span>
          </div>
        </div>
      </header>

      <main className="max-w-xl mx-auto p-6 space-y-6">
        {/* Main Display */}
        <section className="bg-[#0a0a0a] border-2 border-cyan-500/50 rounded-2xl p-6 relative overflow-hidden group">
          <div className="absolute top-0 right-0 p-4">
            <Activity className="w-4 h-4 text-cyan-500/30" />
          </div>
          
          <div className="flex flex-col items-center text-center space-y-6">
            <div className="space-y-1">
              <p className="text-xs font-bold text-white/40 uppercase tracking-[0.2em]">Next Period</p>
              <h3 className="text-xl font-mono font-bold text-cyan-500 tracking-wider">
                {currentPrediction?.period || '0000000000'}
              </h3>
            </div>

            <div className="relative">
              <motion.div 
                key={currentPrediction?.prediction}
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className={cn(
                  "text-7xl font-black italic tracking-tighter sm:text-8xl",
                  currentPrediction?.prediction === 'BIG' ? "text-amber-500" : "text-cyan-500"
                )}
              >
                {currentPrediction?.prediction || '...'}
              </motion.div>
              <div className="mt-2 flex items-center justify-center gap-2">
                <Clock className="w-4 h-4 text-white/40" />
                <span className="text-2xl font-mono font-bold tabular-nums">
                  {countdown}s
                </span>
              </div>
            </div>

            <div className="w-full space-y-2">
              <div className="flex justify-between items-end">
                <span className="text-[10px] font-bold text-white/40 uppercase tracking-widest">Confidence Level</span>
                <span className="text-xl font-black text-cyan-500 italic">{currentPrediction?.confidence || 0}%</span>
              </div>
              <div className="h-2 bg-white/5 rounded-full overflow-hidden border border-white/10">
                <motion.div 
                  initial={{ width: 0 }}
                  animate={{ width: `${currentPrediction?.confidence || 0}%` }}
                  className="h-full bg-gradient-to-r from-cyan-600 to-cyan-400"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Stats Grid */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: 'Total Wins', value: stats.wins, icon: Trophy, color: 'text-emerald-400' },
            { label: 'Losses', value: stats.losses, icon: AlertCircle, color: 'text-rose-500' },
            { label: 'Accuracy', value: `${stats.accuracy}%`, icon: Target, color: 'text-cyan-400' },
            { label: 'Win Streak', value: stats.streak, icon: TrendingUp, color: 'text-emerald-400 font-black' },
          ].map((stat, i) => (
            <div key={i} className="bg-[#0a0a0a] border border-white/5 rounded-xl p-4 flex flex-col items-center justify-center text-center space-y-2 group hover:border-cyan-500/30 transition-colors">
              <stat.icon className={cn("w-5 h-5 opacity-60", stat.color)} />
              <div className="space-y-0.5">
                <p className="text-[9px] font-black text-white/40 uppercase tracking-widest leading-none">{stat.label}</p>
                <p className={cn("text-lg font-black italic", stat.color)}>{stat.value}</p>
              </div>
            </div>
          ))}
        </section>

        {/* Tabs & Content */}
        <section className="space-y-4">
          <div className="flex p-1 bg-[#0a0a0a] border border-white/5 rounded-xl">
            {(['predictions', 'history'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={cn(
                  "flex-1 py-3 text-xs font-black uppercase tracking-widest rounded-lg transition-all",
                  activeTab === tab 
                    ? "bg-cyan-500 text-black shadow-lg shadow-cyan-500/20" 
                    : "text-white/40 hover:text-white"
                )}
              >
                {tab}
              </button>
            ))}
          </div>

          <div className="bg-[#0a0a0a] border border-white/5 rounded-2xl overflow-hidden min-h-[400px]">
            <table className="w-full text-left border-collapse">
              <thead className="bg-white/5">
                <tr>
                  <th className="px-4 py-4 text-[10px] font-black text-white/40 uppercase tracking-widest">Period</th>
                  <th className="px-4 py-4 text-[10px] font-black text-white/40 uppercase tracking-widest">{activeTab === 'predictions' ? 'Predict' : 'Num'}</th>
                  <th className="px-4 py-4 text-[10px] font-black text-white/40 uppercase tracking-widest">{activeTab === 'predictions' ? 'Result' : 'Type'}</th>
                  <th className="px-4 py-4 text-[10px] font-black text-white/40 uppercase tracking-widest">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {activeTab === 'predictions' ? (
                  predictions.length > 0 ? (
                    predictions.map((p, i) => (
                      <motion.tr 
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ delay: i * 0.05 }}
                        key={`${p.period}-${i}`} 
                        className="hover:bg-white/[0.02] transition-colors"
                      >
                        <td className="px-4 py-4 font-mono text-xs font-bold text-white/60">{p.period}</td>
                        <td className={cn(
                          "px-4 py-4 text-xs font-black italic",
                          p.prediction === 'BIG' ? 'text-amber-500' : 'text-cyan-500'
                        )}>{p.prediction}</td>
                        <td className="px-4 py-4 text-xs font-bold">
                          {p.actual ? (
                            <span className={cn("text-[10px] font-black italic", getColor(p.number || 0))}>
                              {p.number} ({p.actual})
                            </span>
                          ) : '...'}
                        </td>
                        <td className="px-4 py-4">
                          <span className={cn(
                            "inline-flex items-center justify-center w-6 h-6 rounded-md text-[10px] font-black",
                            p.status === 'WIN' ? "bg-emerald-500 text-black shadow-lg shadow-emerald-500/20" : 
                            p.status === 'LOSS' ? "bg-rose-500 text-white shadow-lg shadow-rose-500/20" :
                            "bg-white/10 text-white/40"
                          )}>
                            {p.status === 'WIN' ? 'W' : p.status === 'LOSS' ? 'L' : 'P'}
                          </span>
                        </td>
                      </motion.tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={4} className="px-4 py-12 text-center text-white/20 text-xs font-bold uppercase tracking-widest">
                        Awaiting next result...
                      </td>
                    </tr>
                  )
                ) : (
                  results.slice(0, 20).map((r, i) => (
                    <motion.tr 
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ delay: i * 0.05 }}
                      key={`${r.issueNumber}-${i}`} 
                      className="hover:bg-white/[0.02] transition-colors"
                    >
                      <td className="px-4 py-4 font-mono text-xs font-bold text-white/60">{r.issueNumber}</td>
                      <td className={cn("px-4 py-4 text-sm font-black", getColor(parseInt(r.number)))}>{r.number}</td>
                      <td className="px-4 py-4 text-[10px] font-black text-white/40 uppercase tracking-widest">{getBigSmall(parseInt(r.number))}</td>
                      <td className="px-4 py-4">
                        <div className={cn("w-3 h-3 rounded-full", getDotColor(parseInt(r.number)))} />
                      </td>
                    </motion.tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      <footer className="p-8 text-center border-t border-white/5 lg:p-12">
        <div className="flex flex-col items-center space-y-4">
          <div className="w-10 h-1 border-t-2 border-cyan-500/50" />
          <p className="text-[10px] font-black text-cyan-500/40 uppercase tracking-[0.3em]">
            Precision Engineering for Elite Players
          </p>
          <div className="flex items-center gap-6 opacity-30">
            <History className="w-4 h-4 cursor-pointer hover:opacity-100 transition-opacity" />
            <TrendingUp className="w-4 h-4 cursor-pointer hover:opacity-100 transition-opacity" />
            <Activity className="w-4 h-4 cursor-pointer hover:opacity-100 transition-opacity" />
          </div>
        </div>
      </footer>
    </div>
  );
}
