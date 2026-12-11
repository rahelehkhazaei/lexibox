import { ArrowDownUp, BookOpen, Brain, Ear, Keyboard, Layers, MessagesSquare, Volume2 } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { isAndroid } from '../native';
import type { Data, Mode } from '../domain/model';
import { modes } from '../domain/model';

export const modeIcons = {
  production: ArrowDownUp, recognition: BookOpen, spelling: Keyboard, listening: Ear, context: MessagesSquare, flashcard: Layers,
};

export function modeName(mode: Mode, language: string) {
  return {
    production: `English → ${language}`, recognition: `${language} → English`,
    spelling: 'Listening · spelling', listening: 'Listening · meaning',
    context: 'Context practice', flashcard: 'Flashcards',
  }[mode];
}

export const modeDescriptions: Record<Mode, string> = {
  production: 'Recall the word from English',
  recognition: 'Translate into English',
  spelling: 'Type what you hear',
  listening: 'Recall the English meaning',
  context: 'Fill in a word or phrase',
  flashcard: 'Recall before you reveal',
};

export function LanguageSelect({ data, onChange, value = data.settings.language, label = 'Study language' }: {
  data: Data; onChange: (value: string) => void; value?: string; label?: string;
}) {
  return <select value={value} aria-label={label} onChange={(event) => onChange(event.target.value)}>
    {data.settings.languages.map(({ code, name }) => <option value={code} key={code}>{name}</option>)}
  </select>;
}

export function ModeSelect({ value, onChange, language }: { value: Mode; onChange: (value: Mode) => void; language: string }) {
  return <select aria-label="Training mode" value={value} onChange={(event) => onChange(event.target.value as Mode)}>
    {modes.map((mode) => <option key={mode} value={mode}>{modeName(mode, language)}</option>)}
  </select>;
}

export function SectionHeader({ title, description, children }: { title: string; description?: string; children?: ReactNode }) {
  return <div className="section-header">
    <div><h1>{title}</h1>{description && <p>{description}</p>}</div>
    {children}
  </div>;
}

export function Empty({ title, children }: { title: string; children: ReactNode }) {
  return <div className="empty panel"><span className="tile-icon"><Brain size={22} /></span><h2>{title}</h2><div>{children}</div></div>;
}

export function AudioButton({ children, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className="button secondary audio-button" disabled={!isAndroid} {...props}><Volume2 size={17} />{children}</button>;
}

export function BoxStrip({ boxes }: { boxes: number[] }) {
  const max = Math.max(1, ...boxes);
  return <div className="box-strip">
    {boxes.map((count, i) => <div key={i} className="box-tile" style={{ '--strength': count / max } as React.CSSProperties}>
      <strong>{count}</strong><span>Box {i + 1}</span><i aria-hidden="true" />
    </div>)}
  </div>;
}

export type Change = (data: Data) => Data;
export type Commit = (change: Change, replace?: boolean) => Promise<Data | undefined>;
export type Speak = (language: string, value: string, slow?: boolean) => void;

export function elapsed(seconds: number): string {
  return seconds >= 60 ? `${Math.floor(seconds / 60)}m ${seconds % 60}s` : `${seconds}s`;
}
