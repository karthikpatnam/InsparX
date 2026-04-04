import React from 'react';
import { Icons } from './Icons';
import { motion } from 'motion/react';

export const Dashboard: React.FC = () => {
  return (
    <div className="space-y-8">
      {/* Weather Alert Banner */}
      <motion.section 
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-[#FFF9E6] p-4 md:p-6 rounded-2xl flex items-center gap-4 animate-pulse-subtle border border-amber-200/50"
      >
        <div className="bg-amber-100 p-3 rounded-full text-amber-700 shrink-0">
          <Icons.CloudRain className="w-6 h-6" />
        </div>
        <div className="flex-1">
          <h4 className="font-headline font-bold text-amber-900 text-base md:text-lg">Weather Alert</h4>
          <p className="text-sm text-amber-800/80 leading-tight">Upcoming Heavy Rainfall warning in your service area. Drive with caution.</p>
        </div>
        <Icons.AlertTriangle className="text-amber-400 w-6 h-6 shrink-0" />
      </motion.section>

      {/* Bento Grid Hero */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {/* Risk Score Dial Card */}
        <div className="bg-surface-container-lowest rounded-3xl p-6 md:p-8 shadow-[0_8px_24px_rgba(25,27,35,0.04)] flex flex-col items-center justify-center text-center relative overflow-hidden lg:col-span-1">
          <div className="absolute top-0 right-0 w-32 h-32 bg-primary/5 rounded-full -mr-16 -mt-16"></div>
          <h3 className="font-headline font-bold text-secondary mb-6 self-start">Risk Score</h3>
          <div className="relative w-40 h-40 md:w-48 md:h-48 flex items-center justify-center">
            <svg className="w-full h-full transform -rotate-90">
              <circle className="text-surface-container" cx="50%" cy="50%" fill="transparent" r="42%" stroke="currentColor" strokeWidth="12"></circle>
              <circle className="text-emerald-500" cx="50%" cy="50%" fill="transparent" r="42%" stroke="currentColor" strokeDasharray="264" strokeDashoffset="180" strokeLinecap="round" strokeWidth="12"></circle>
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-3xl md:text-4xl font-headline font-extrabold text-emerald-600">Low</span>
              <span className="text-[10px] md:text-xs font-bold text-secondary uppercase tracking-widest mt-1">Status</span>
            </div>
          </div>
          <p className="mt-6 text-sm text-on-surface-variant font-medium max-w-[200px]">Your activity metrics are within the optimal safety threshold.</p>
        </div>

        {/* Premium Card */}
        <div className="luminous-gradient text-on-primary rounded-3xl p-6 md:p-8 shadow-[0_8px_24px_rgba(0,63,177,0.15)] flex flex-col justify-between overflow-hidden relative md:col-span-1 lg:col-span-2">
          <div className="absolute top-0 right-0 p-6 opacity-20">
            <Icons.ShieldCheck className="w-24 h-24 md:w-32 md:h-32" />
          </div>
          <div className="relative z-10">
            <p className="text-primary-container text-xs md:text-sm font-bold tracking-widest uppercase">Active Coverage</p>
            <h2 className="font-headline font-extrabold text-4xl md:text-5xl lg:text-6xl mt-2 tracking-tight">Weekly Premium</h2>
          </div>
          <div className="mt-8 flex items-baseline gap-2 relative z-10">
            <span className="text-5xl md:text-6xl lg:text-7xl font-headline font-bold tracking-tighter">₹45</span>
            <span className="text-primary-container font-bold text-lg">/ week</span>
          </div>
          <div className="mt-6 pt-6 border-t border-white/10 flex justify-between items-center relative z-10">
            <span className="text-sm font-medium opacity-90">Next billing: Oct 24</span>
            <Icons.ChevronRight className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Quick Actions & Insights */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-1 space-y-4">
          <h3 className="font-headline font-bold text-lg px-1">Quick Actions</h3>
          <div className="grid grid-cols-2 lg:grid-cols-1 gap-4">
            <ActionCard 
              icon={<Icons.FileText />} 
              title="Premium Details" 
              desc="History & Breakdown" 
            />
            <ActionCard 
              icon={<Icons.ShieldCheck />} 
              title="Policy Status" 
              desc="View active certificates" 
            />
          </div>
        </section>

        {/* Environmental Insights Card */}
        <section className="lg:col-span-2 space-y-4">
          <h3 className="font-headline font-bold text-lg px-1">Risk Environment</h3>
          <div className="bg-surface-container-lowest rounded-3xl p-6 shadow-[0_4px_12px_rgba(25,27,35,0.03)] overflow-hidden h-full flex flex-col">
            <div className="flex justify-between items-center mb-6">
              <div className="flex items-center gap-2">
                <Icons.Radar className="w-5 h-5 text-primary" />
                <span className="text-sm font-bold text-on-surface">Live Telemetry</span>
              </div>
              <span className="text-[10px] font-bold text-primary px-3 py-1 bg-primary/10 rounded-full tracking-widest">REAL-TIME</span>
            </div>
            <div className="relative flex-1 min-h-[160px] w-full rounded-2xl overflow-hidden bg-slate-200 group">
              <img 
                className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110" 
                src="https://picsum.photos/seed/mumbai-map/1200/600" 
                alt="Risk Map"
                referrerPolicy="no-referrer"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent"></div>
              <div className="absolute bottom-4 left-4 text-white">
                <p className="text-[10px] font-bold opacity-70 tracking-widest uppercase">Current Location</p>
                <p className="font-headline font-bold text-lg">Andheri East, Mumbai</p>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};

const ActionCard = ({ icon, title, desc }: { icon: React.ReactNode, title: string, desc: string }) => (
  <button className="flex flex-col items-start p-5 bg-surface-container-low hover:bg-surface-container-high transition-all rounded-2xl text-left group w-full border border-transparent hover:border-primary/10">
    <div className="bg-primary/10 p-3 rounded-xl text-primary mb-4 group-hover:scale-110 transition-transform">
      {React.cloneElement(icon as React.ReactElement, { className: "w-6 h-6 fill-primary/20" })}
    </div>
    <span className="font-headline font-bold text-on-surface text-base">{title}</span>
    <span className="text-xs text-on-surface-variant mt-1 font-medium">{desc}</span>
  </button>
);
