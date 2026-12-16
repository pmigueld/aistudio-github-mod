import React from 'react';
import { Monitor, Sun, Moon } from 'lucide-react';
import { ThemePreference } from '../utils/appShellMachine';

interface ThemeControlProps {
  preference: ThemePreference;
  onChange: (preference: ThemePreference) => void;
}

const OPTIONS: Array<{
  value: ThemePreference;
  label: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  { value: 'system', label: 'System', Icon: Monitor },
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'dark', label: 'Dark', Icon: Moon },
];

export const ThemeControl: React.FC<ThemeControlProps> = ({
  preference,
  onChange,
}) => {
  return (
    <div
      role="group"
      aria-label="Solarized color theme"
      className="inline-flex items-center rounded-lg border border-[var(--sol-border)] bg-[var(--sol-surface-alt)] p-0.5"
    >
      {OPTIONS.map(({ value, label, Icon }) => {
        const active = preference === value;
        return (
          <button
            key={value}
            type="button"
            data-testid={`theme-btn-${value}`}
            onClick={() => onChange(value)}
            aria-pressed={active}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--sol-accent)] ${
              active
                ? 'bg-[var(--sol-surface)] text-[var(--sol-fg)] shadow-xs'
                : 'text-[var(--sol-fg-muted)] hover:text-[var(--sol-fg)]'
            }`}
          >
            <Icon className="w-3.5 h-3.5" aria-hidden="true" />
            {label}
          </button>
        );
      })}
    </div>
  );
};
