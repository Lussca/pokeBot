import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'DeckForge — Deck Builder',
  description: 'Análise de listas e montagem de deck para Pokémon TCG (Standard)',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
