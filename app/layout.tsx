import type { Metadata } from 'next';
import '../calendar.css';

export const metadata: Metadata = {
  title: 'spreadCalendar',
  description: '스프레드서울 직원 전용 공유 일정표',
  icons: { icon: '/favicon.svg' },
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="ko"><head><link rel="stylesheet" href="https://use.typekit.net/tic8dfh.css" /></head><body>{children}</body></html>;
}
