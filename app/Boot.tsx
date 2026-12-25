'use client';
import { useEffect } from 'react';
export default function Boot() {
  useEffect(() => { void import('../calendar.js'); }, []);
  return null;
}
