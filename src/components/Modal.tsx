import React, { useEffect } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { Icons } from './Icons';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];

export const Modal: React.FC<ModalProps> = ({ isOpen, onClose, title, children }) => {
  const prefersReduced = useReducedMotion();

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={title}
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 0.18, ease: EASE_OUT } }}
            exit={{ opacity: 0, transition: { duration: 0.13, ease: EASE_OUT } }}
            onClick={onClose}
            className="absolute inset-0 bg-scrim"
          />
          <motion.div
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 8 }}
            animate={
              prefersReduced
                ? { opacity: 1, transition: { duration: 0.12 } }
                : { opacity: 1, scale: 1, y: 0, transition: { duration: 0.22, ease: EASE_OUT } }
            }
            exit={
              prefersReduced
                ? { opacity: 0, transition: { duration: 0.1 } }
                : { opacity: 0, scale: 0.97, y: 4, transition: { duration: 0.15, ease: EASE_OUT } }
            }
            className="bg-surface border border-rule w-full max-w-lg rounded-xl shadow-lg relative z-10 overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-rule flex justify-between items-center gap-3">
              <h3 className="font-headline font-bold text-lg text-ink">{title}</h3>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center hover:bg-paper-2 rounded-lg transition-colors text-ink-2 hover:text-ink"
              >
                <Icons.X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 max-h-[75dvh] overflow-y-auto">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
