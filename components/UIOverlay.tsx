import React from 'react';
import { HandStats } from '../types';
import { RefreshCw, ArrowRight } from 'lucide-react';

interface UIOverlayProps {
  stats: HandStats;
  loading: boolean;
  onReset?: () => void;
  onNextLevel?: () => void;
}

const UIOverlay: React.FC<UIOverlayProps> = ({ stats, loading, onReset, onNextLevel }) => {
  if (loading) {
    return (
      <div className="absolute inset-0 flex items-center justify-center bg-black bg-opacity-80 z-50 text-white flex-col gap-4">
        <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
        <p className="text-lg font-light tracking-wider">Initializing Fluid Vision...</p>
      </div>
    );
  }

  // Level Theme Names
  const getLevelName = (lvl: number) => {
      if (lvl === 1) return "Glass";
      if (lvl === 2) return "Magma";
      return "Cyber";
  };

  const levelColor = stats.level === 1 ? "text-blue-400" : stats.level === 2 ? "text-orange-500" : "text-green-400";

  return (
    <div className="absolute inset-0 pointer-events-none p-6 flex flex-col justify-between z-10">
      {/* Header */}
      <div className="flex justify-between items-start">
        <h1 className="text-2xl font-bold text-white tracking-tight drop-shadow-md">
          Liquid<span className={levelColor}>{getLevelName(stats.level || 1)}</span>
        </h1>
        <div className="text-xs font-mono text-white/50 border border-white/20 px-2 py-1 rounded">
            LEVEL {stats.level || 1}
        </div>
      </div>

      {/* Broken Screen UI Options */}
      {stats.isBroken && (
         <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-6 pointer-events-auto w-full px-4">
            <h2 className="text-5xl font-black text-transparent bg-clip-text bg-gradient-to-b from-white to-gray-400 drop-shadow-2xl tracking-tighter uppercase text-center">
                Shattered
            </h2>
            
            <div className="flex flex-col sm:flex-row gap-4 mt-4">
                {/* Replay Button */}
                <button 
                    onClick={onReset}
                    className="group flex items-center justify-center gap-2 px-6 py-3 bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/30 rounded-full transition-all duration-300 hover:scale-105 active:scale-95 shadow-lg min-w-[160px]"
                >
                    <RefreshCw size={20} className="text-white/80 group-hover:rotate-180 transition-transform duration-500" />
                    <span className="text-white font-medium tracking-wide">Replay</span>
                </button>

                {/* Continue Button */}
                <button 
                    onClick={onNextLevel}
                    className={`group flex items-center justify-center gap-2 px-6 py-3 backdrop-blur-md border rounded-full transition-all duration-300 hover:scale-105 active:scale-95 shadow-[0_0_20px_rgba(255,255,255,0.2)] min-w-[160px]
                        ${stats.level === 1 ? 'bg-blue-600/80 hover:bg-blue-500/80 border-blue-400/50' : 
                          stats.level === 2 ? 'bg-orange-600/80 hover:bg-orange-500/80 border-orange-400/50' : 
                          'bg-green-600/80 hover:bg-green-500/80 border-green-400/50'}`}
                >
                    <span className="text-white font-bold tracking-wide">Continue</span>
                    <ArrowRight size={20} className="text-white group-hover:translate-x-1 transition-transform" />
                </button>
            </div>
         </div>
      )}

      {/* Hand Nodes Visualization */}
      {!stats.isBroken && stats.fingers.map((f, i) => (
         <div 
            key={i}
            className={`absolute w-3 h-3 rounded-full transform -translate-x-1/2 -translate-y-1/2 backdrop-blur-sm shadow-lg
                ${stats.level === 1 ? 'bg-blue-400/30 shadow-blue-500/50' : 
                  stats.level === 2 ? 'bg-orange-400/30 shadow-orange-500/50' : 
                  'bg-green-400/30 shadow-green-500/50'}`}
            style={{ left: `${f.x * 100}%`, top: `${f.y * 100}%` }}
         />
      ))}

      {/* Stats Panel */}
      {!stats.isBroken && (
        <div className="flex justify-end">
            <div className="bg-black/60 backdrop-blur-lg border border-white/10 rounded-xl p-4 text-xs text-gray-400 max-w-xs transition-opacity duration-500">
                <p className="mb-2"><strong className="text-white">Instructions:</strong></p>
                <ul className="list-disc pl-4 space-y-1">
                    <li>Fluid reacts to your hand movement.</li>
                    <li>
                        Hold <span className="font-bold text-white">TWO FISTS</span> steady for 
                        <span className={`font-bold ml-1 ${levelColor}`}>{stats.targetCrackTime}s</span>.
                    </li>
                    <li>Keep holding until it <span className="text-red-300 font-bold">SHATTERS</span>.</li>
                </ul>
            </div>
        </div>
      )}
    </div>
  );
};

export default UIOverlay;