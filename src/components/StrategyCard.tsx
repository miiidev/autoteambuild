import PokemonSprite from "./PokemonSprite";
import { getTacticalAdvice } from "../lib/tacticalAdvisor";
import ShieldRoundedIcon from "@mui/icons-material/ShieldRounded";
import HandshakeRoundedIcon from "@mui/icons-material/HandshakeRounded";
import SmartToyRoundedIcon from "@mui/icons-material/SmartToyRounded";
import type { OptimizedTeamResult } from "../types/api";

interface StrategyCardProps {
  strategy: OptimizedTeamResult;
  index: number;
  isDark: boolean;
  onInspect: (member: any, e: React.MouseEvent<HTMLElement>) => void;
  onExport: (team: any[]) => void;
}

export default function StrategyCard({ strategy, index, isDark, onInspect, onExport }: StrategyCardProps) {
  const evaluation = strategy.evaluation;
  const baseEvalScore = evaluation?.score || 0;
  const uniqueTypesList = evaluation?.uniqueTypes || [];
  const uniqueTypesCount = uniqueTypesList.length;
  const synergyScore = strategy.score - baseEvalScore;
  const tacticalAdvice = getTacticalAdvice(strategy.team);

  return (
    <div className={`strategy-card opacity-0 rounded-2xl p-6 shadow-sm border hover:shadow-md transition-shadow duration-200 ${isDark ? "bg-slate-950 border-slate-800" : "bg-white border-slate-200"}`}>
      <div className={`flex flex-col sm:flex-row justify-between sm:items-center border-b pb-4 mb-6 gap-4 ${isDark ? "border-slate-800" : "border-slate-100"}`}>
        <div>
          <h3 className="text-base font-black text-indigo-500 uppercase tracking-wider">{strategy.archetype.replace("_", " ")} ({index + 1})</h3>
          <p className={`text-xs font-medium mt-0.5 ${isDark ? "text-slate-400" : "text-slate-500"}`}>Total Composite Rating: <span className="text-indigo-500 font-black font-mono text-sm">{strategy.score}</span></p>
        </div>
        <button onClick={() => onExport(strategy.team)} className="text-[11px] bg-slate-900 text-white px-3 py-2 rounded-xl hover:bg-slate-800 font-bold tracking-wide transition shadow-sm self-start sm:self-center dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200">Copy Showdown Text</button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
        <div className={`border rounded-xl p-4 shadow-sm ${isDark ? "bg-slate-900/50 border-slate-800" : "bg-slate-50 border-slate-100"}`}>
          <div className="flex justify-between items-center mb-2">
            <span className={`text-[11px] font-bold uppercase tracking-wider flex items-center gap-1 ${isDark ? "text-slate-400" : "text-slate-500"}`}><ShieldRoundedIcon sx={{ fontSize: 13 }} /> Defensive Core Types</span>
            <span className={`text-xs font-bold font-mono ${isDark ? "text-slate-300" : "text-slate-700"}`}>{uniqueTypesCount} Unique</span>
          </div>
          <div className={`w-full h-1.5 rounded-full overflow-hidden ${isDark ? "bg-slate-800" : "bg-slate-200"}`}>
            <div className="bg-emerald-500 h-full rounded-full transition-all duration-500" style={{ width: `${Math.min(100, (uniqueTypesCount / 18) * 100)}%` }} />
          </div>
          <p className={`text-[10px] mt-2 truncate w-full ${isDark ? "text-slate-500" : "text-slate-400"}`}>Coverage: {uniqueTypesList.join(', ')}</p>
        </div>

        <div className={`border rounded-xl p-4 shadow-sm ${isDark ? "bg-slate-900/50 border-slate-800" : "bg-slate-50 border-slate-100"}`}>
          <div className="flex justify-between items-center mb-2">
            <span className={`text-[11px] font-bold uppercase tracking-wider flex items-center gap-1 ${isDark ? "text-slate-400" : "text-slate-500"}`}><HandshakeRoundedIcon sx={{ fontSize: 13 }} /> Mechanical Synergy</span>
            <span className={`text-xs font-bold font-mono ${isDark ? "text-slate-300" : "text-slate-700"}`}>{Math.round(synergyScore)} pts</span>
          </div>
          <div className={`w-full h-1.5 rounded-full overflow-hidden ${isDark ? "bg-slate-800" : "bg-slate-200"}`}>
            <div className="bg-indigo-500 h-full rounded-full transition-all duration-500" style={{ width: `${Math.min(100, Math.max(0, synergyScore))}%` }} />
          </div>
          <p className={`text-[10px] mt-2 truncate w-full ${isDark ? "text-slate-500" : "text-slate-400"}`}>Calculated from abilities, items, movesets, and field mechanics.</p>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
        {strategy.team.map((member) => (
          <div key={member.name} onClick={(e) => onInspect(member, e)} className={`border rounded-xl p-3 flex flex-col items-center cursor-pointer transition-all duration-200 ease-out group relative shadow-sm hover:-translate-y-1 hover:shadow-lg ${isDark ? "bg-slate-900 border-slate-800 hover:border-indigo-500 hover:bg-indigo-900/20" : "bg-slate-50 border-slate-200 hover:border-indigo-500 hover:bg-indigo-50/50"}`}>
            <div className="h-16 flex items-end justify-center mb-2">
              <PokemonSprite displayName={member.name} className="max-h-full object-contain group-hover:scale-110 transition-transform duration-200" />
            </div>
            <span className={`text-xs font-bold truncate w-full text-center ${isDark ? "text-slate-200" : "text-slate-800"}`}>{member.name}</span>
            <span className="text-[10px] text-slate-400 truncate w-full text-center mt-0.5">{member.build?.item || "No Item"}</span>
          </div>
        ))}
      </div>

      <div className={`mt-6 border rounded-xl p-5 ${isDark ? "bg-indigo-950/20 border-indigo-900/30" : "bg-indigo-50/30 border-indigo-50"}`}>
        <h4 className={`text-xs font-black uppercase tracking-widest mb-4 flex items-center gap-2 ${isDark ? "text-indigo-400" : "text-indigo-900"}`}><SmartToyRoundedIcon sx={{ fontSize: 16 }} /> Coach's Tactical Playbook</h4>
        <div>
          <h5 className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2">Winning Positions & Counters</h5>
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {tacticalAdvice.map((strat, i) => (
              <li key={i} className={`p-3 rounded-xl border shadow-sm relative overflow-hidden ${isDark ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200"}`}>
                <div className={`absolute top-0 right-0 px-2 py-0.5 rounded-bl-lg text-[9px] font-bold uppercase text-white ${strat.category === 'Lead' ? 'bg-indigo-500' : strat.category === 'Pair' ? 'bg-emerald-500' : strat.category === 'Speed' ? 'bg-sky-500' : strat.category === 'Counter' ? 'bg-rose-500' : strat.category === 'Gap' ? 'bg-amber-500' : 'bg-slate-500'}`}>{strat.category}</div>
                <h6 className={`text-xs font-bold flex items-center gap-1.5 mb-1 ${isDark ? "text-slate-200" : "text-slate-800"}`}><span>{strat.icon}</span> {strat.title}</h6>
                <p className={`text-[11px] leading-relaxed ${isDark ? "text-slate-400" : "text-slate-500"}`}>{strat.desc}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
