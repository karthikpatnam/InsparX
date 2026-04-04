import React from 'react';
import { Icons } from './Icons';
import { motion } from 'motion/react';

export const Profile: React.FC = () => {
  return (
    <div className="space-y-12">
      {/* Progress Indicator */}
      <div className="max-w-2xl mx-auto">
        <div className="flex justify-between items-end mb-4">
          <div>
            <span className="text-xs md:text-sm font-bold text-secondary tracking-widest block mb-1 uppercase">Step 02 of 04</span>
            <h1 className="font-headline text-3xl md:text-4xl font-bold tracking-tight text-on-background">Your Profile</h1>
          </div>
          <div className="text-right">
            <span className="text-sm font-bold text-primary">50% Complete</span>
          </div>
        </div>
        <div className="h-2 w-full bg-surface-container-highest rounded-full overflow-hidden">
          <div className="h-full luminous-gradient w-1/2 rounded-full"></div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
        <div className="space-y-8">
          {/* Location Card */}
          <div className="bg-surface-container-lowest p-6 md:p-8 rounded-3xl shadow-[0_8px_24px_rgba(25,27,35,0.04)] border border-transparent hover:border-primary/10 transition-all">
            <div className="flex items-start gap-4 mb-6">
              <div className="p-3 bg-primary/10 rounded-xl text-primary shrink-0">
                <Icons.Search className="w-6 h-6" />
              </div>
              <div>
                <h2 className="font-headline text-xl font-bold text-on-surface">Primary Location</h2>
                <p className="text-on-surface-variant text-sm mt-1">Tell us where you plan to offer your services.</p>
              </div>
            </div>
            <div className="relative group">
              <Icons.Search className="absolute left-4 top-1/2 -translate-y-1/2 text-outline w-5 h-5 group-focus-within:text-primary transition-colors" />
              <input 
                className="w-full bg-surface-container-low border-0 focus:ring-2 focus:ring-primary/20 rounded-xl py-4 pl-12 pr-4 text-on-surface placeholder:text-outline/70 transition-all font-medium" 
                placeholder="Search city or region..." 
                type="text"
              />
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {['San Francisco', 'Austin', 'Remote', 'Mumbai', 'London'].map(city => (
                <span key={city} className="px-3 py-1.5 bg-surface-container-high rounded-full text-[10px] font-bold uppercase tracking-wider text-secondary cursor-pointer hover:bg-primary hover:text-on-primary transition-all active:scale-95">
                  {city}
                </span>
              ))}
            </div>
          </div>

          {/* Working Hours Card */}
          <div className="bg-surface-container-lowest p-6 md:p-8 rounded-3xl shadow-[0_8px_24px_rgba(25,27,35,0.04)] border border-transparent hover:border-primary/10 transition-all">
            <div className="flex items-start gap-4 mb-6">
              <div className="p-3 bg-secondary-container rounded-xl text-secondary shrink-0">
                <Icons.Clock className="w-6 h-6" />
              </div>
              <div>
                <h2 className="font-headline text-xl font-bold text-on-surface">Preferred Working Hours</h2>
                <p className="text-on-surface-variant text-sm mt-1">Set your typical availability window for matches.</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-[10px] font-bold text-outline uppercase tracking-widest pl-1">Start Time</label>
                <input className="w-full bg-surface-container-low border-0 focus:ring-2 focus:ring-primary/20 rounded-xl py-4 px-4 text-on-surface font-medium transition-all" type="time" defaultValue="09:00"/>
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-bold text-outline uppercase tracking-widest pl-1">End Time</label>
                <input className="w-full bg-surface-container-low border-0 focus:ring-2 focus:ring-primary/20 rounded-xl py-4 px-4 text-on-surface font-medium transition-all" type="time" defaultValue="17:00"/>
              </div>
            </div>
            <div className="mt-6 flex items-center gap-3 p-4 bg-tertiary-fixed/30 rounded-2xl">
              <Icons.Info className="text-tertiary w-5 h-5 shrink-0" />
              <p className="text-xs font-bold text-tertiary leading-relaxed">Gig workers with flexible 8-hour windows see 40% higher policy engagement.</p>
            </div>
          </div>
        </div>

        <div className="space-y-8">
          {/* Earnings Card */}
          <div className="bg-surface-container-lowest p-6 md:p-8 rounded-3xl shadow-[0_8px_24px_rgba(25,27,35,0.04)] border border-transparent hover:border-primary/10 transition-all">
            <div className="flex items-start gap-4 mb-6">
              <div className="p-3 bg-primary/10 rounded-xl text-primary shrink-0">
                <Icons.DollarSign className="w-6 h-6" />
              </div>
              <div>
                <h2 className="font-headline text-xl font-bold text-on-surface">Weekly Earnings</h2>
                <p className="text-on-surface-variant text-sm mt-1">Your estimated gross income helps us tailor risk coverage.</p>
              </div>
            </div>
            <div className="relative">
              <div className="absolute left-4 top-1/2 -translate-y-1/2 text-primary font-bold text-2xl">$</div>
              <input 
                className="w-full bg-surface-container-low border-0 focus:ring-2 focus:ring-primary/20 rounded-xl py-5 pl-10 pr-4 text-on-surface font-headline font-bold text-3xl transition-all" 
                placeholder="0.00" 
                type="number"
              />
              <div className="absolute right-4 top-1/2 -translate-y-1/2 text-outline text-[10px] font-bold uppercase tracking-widest">USD</div>
            </div>
            <div className="mt-4 flex justify-between items-center text-[10px] font-bold text-on-surface-variant px-1 uppercase tracking-widest">
              <span>Minimum: $200</span>
              <span>Targeted: High Precision</span>
            </div>
          </div>

          {/* Action Area */}
          <div className="flex flex-col items-center gap-6 pt-4">
            <button className="w-full luminous-gradient text-on-primary font-headline font-bold text-xl py-5 rounded-full shadow-2xl hover:opacity-90 active:scale-95 transition-all flex justify-center items-center gap-3">
              Continue
              <Icons.ArrowRight className="w-6 h-6" />
            </button>
            <button className="text-sm font-bold text-secondary hover:text-primary transition-colors py-2 uppercase tracking-widest">
              I'll complete this later
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
