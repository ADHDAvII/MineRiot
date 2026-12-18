import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Command,
  Search,
  Server,
  Sparkles,
  X,
} from 'lucide-react';

export interface CommandPaletteItem {
  id: string;
  label: string;
  description: string;
  category: 'Navigation' | 'Action' | 'Miner';
  badge?: string;
  locked?: boolean;
  icon: React.ReactNode;
  onSelect: () => void;
}

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  items: CommandPaletteItem[];
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({ isOpen, onClose, items }) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      setActiveIndex(0);
      return;
    }
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 15);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q)
        || item.description.toLowerCase().includes(q)
        || item.category.toLowerCase().includes(q),
    );
  }, [items, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((idx) => (filtered.length > 0 ? (idx + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((idx) => (filtered.length > 0 ? (idx - 1 + filtered.length) % filtered.length : 0));
      } else if (e.key === 'Enter' && filtered[activeIndex]) {
        e.preventDefault();
        filtered[activeIndex].onSelect();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, filtered, isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="cmdk-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Quick command palette"
      onClick={onClose}
    >
      <div className="cmdk-modal" onClick={(e) => e.stopPropagation()}>
        <div className="cmdk-header">
          <Search size={16} className="cmdk-search-icon" />
          <input
            ref={inputRef}
            type="text"
            className="cmdk-input"
            placeholder="Jump to view, Stripe Billing, device IP, or action..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Filter commands and views"
          />
          <button
            type="button"
            className="cmdk-close"
            onClick={onClose}
            aria-label="Close command palette"
          >
            <X size={15} />
          </button>
        </div>

        <div className="cmdk-results" role="listbox" aria-label="Matching commands">
          {filtered.length === 0 ? (
            <div className="cmdk-empty">
              <Sparkles size={18} />
              <span>No matching command or device for “{query}”.</span>
            </div>
          ) : (
            filtered.map((item, index) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={index === activeIndex}
                className={`cmdk-item ${index === activeIndex ? 'is-active' : ''}`}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => {
                  item.onSelect();
                  onClose();
                }}
              >
                <span className="cmdk-item-icon">
                  {item.category === 'Miner' ? <Server size={15} /> : item.icon}
                </span>
                <span className="cmdk-item-copy">
                  <strong>{item.label}</strong>
                  <small>{item.description}</small>
                </span>
                <span className="cmdk-item-meta">
                  {item.badge && <em className="cmdk-badge">{item.badge}</em>}
                  <span className="cmdk-category">{item.category}</span>
                  <ArrowRight size={13} />
                </span>
              </button>
            ))
          )}
        </div>

        <div className="cmdk-footer">
          <span>
            <Command size={12} /> + K to toggle
          </span>
          <span>↑ ↓ navigate · ↵ select · Esc close</span>
        </div>
      </div>
    </div>
  );
};
