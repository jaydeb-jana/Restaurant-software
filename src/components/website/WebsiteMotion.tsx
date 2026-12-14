import React from 'react';
import { motion } from 'motion/react';

const LUXURY_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

interface SiteMotionProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}

/**
 * Above-the-fold immediate entrance animation (never gated by scroll,
 * compositor-only transform + opacity so first paint stays snappy).
 */
export function SiteHeroReveal({ children, className, delay = 0 }: SiteMotionProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.48, delay, ease: LUXURY_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Framed hero media entrance with subtle optical settle.
 */
export function SiteHeroFrame({ children, className, delay = 0.14 }: SiteMotionProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 18, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.58, delay, ease: LUXURY_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Smooth scroll-triggered reveal for below-the-fold hospitality sections.
 * Low threshold (0.06) + once:true ensures content never stays hidden on tall mobile screens.
 */
export function SiteScrollReveal({ children, className, delay = 0 }: SiteMotionProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.06 }}
      transition={{ duration: 0.52, delay, ease: LUXURY_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Staggered grid wrapper for signature dishes, reviews, and editorial cards.
 */
export function SiteStaggerGrid({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <motion.div
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount: 0.06 }}
      variants={{
        hidden: {},
        visible: {
          transition: {
            staggerChildren: 0.065,
          },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function SiteStaggerItem({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y: 16 },
        visible: {
          opacity: 1,
          y: 0,
          transition: { duration: 0.44, ease: LUXURY_EASE },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
