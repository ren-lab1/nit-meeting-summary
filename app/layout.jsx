import './globals.css';
import './meeting-layout.css';

export const metadata = {
  title: 'Нить — итоги встреч и задачи',
  description: 'Превратите текст встречи в краткое резюме и конкретные задачи.',
  robots: { index: false, follow: false }
};
export default function RootLayout({ children }) {
  return <html lang="ru"><body>{children}</body></html>;
}
