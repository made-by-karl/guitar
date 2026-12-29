import { Injectable, signal } from '@angular/core';
import { Measure, PlayingAction, PlayingPatternActionGrip } from '@/app/features/patterns/services/playing-patterns.model';
import { cloneMeasure } from '@/app/features/patterns/services/playing-pattern-clone';
import { parseGrip } from '@/app/features/grips/services/grips/grip.model';
import type { SongPart } from '@/app/features/sheets/services/song-sheets.model';

export type ClipboardKind = 'measures' | 'action' | 'part';
export interface ClipboardPart {
  section: string;
  notes: string;
  measures: Measure[];
}
export interface ClipboardEntry {
  readonly id: number;
  readonly kind: ClipboardKind;
  readonly preview: string;
  readonly title: string;
}
interface Snapshot extends ClipboardEntry { measures: Measure[]; part?: Omit<ClipboardPart, 'measures'>; key: string; }

const HISTORY_LIMIT_PER_KIND = 10;

/** Session-only snapshots. Payloads never escape without a fresh deep clone. */
@Injectable({ providedIn: 'root' })
export class MusicClipboardService {
  private nextId = 1;
  private readonly snapshots = new Map<number, Snapshot>();
  private readonly history = signal<readonly ClipboardEntry[]>([]);
  readonly entries = this.history.asReadonly();

  copyMeasures(measures: readonly Measure[]): void {
    if (!measures.length) return;
    const techniques = [...new Set(measures.flatMap(measure => measure.actions.flatMap(action => action ? [action.technique] : [])))];
    const grips = [...new Set(measures.flatMap(measure => (measure.actionGrips ?? []).map(grip => grip.name)))];
    const preview = [
      `${measures.length} ${measures.length === 1 ? 'measure' : 'measures'}`,
      measures.map(measure => measure.timeSignature).join(', '),
      techniques.join(', ') || 'empty rhythm',
      ...(grips.length ? [`Grips: ${grips.join(', ')}`] : [])
    ].join(' · ');
    this.add('measures', measures, preview, `${measures.length} ${measures.length === 1 ? 'measure' : 'measures'}`);
  }

  copyAction(action: PlayingAction, grip: PlayingPatternActionGrip | undefined): void {
    const preview = [describeAction(action), grip ? `Grip: ${grip.name}` : 'Inherits destination grip'].filter(Boolean).join(' · ');
    this.add('action', [{ timeSignature: '4/4', actions: [action], actionGrips: grip ? [{ ...grip, measureIndex: 0, actionIndex: 0 }] : [] }], preview, action.technique);
  }

  copyPart(part: SongPart): void {
    this.add('part', part.measures.map(item => item.measure),
      `${part.measures.length} ${part.measures.length === 1 ? 'measure' : 'measures'}`,
      part.section || 'Untitled part', { section: part.section, notes: part.notes });
  }

  private add(kind: ClipboardKind, measures: readonly Measure[], preview: string, title: string, part?: Omit<ClipboardPart, 'measures'>): void {
    // Explicit grips are serialized fingerings, independent of a sheet/library record.
    for (const measure of measures) for (const ref of measure.actionGrips ?? []) {
      try {
        if (parseGrip(ref.gripId).strings.length !== 6) throw new Error();
      } catch {
        throw new Error(`Cannot copy: explicit grip “${ref.name}” is unavailable. Assign a valid grip first.`);
      }
    }
    const copies = measures.map(m => cloneMeasure({ ...m, actionGrips: (m.actionGrips ?? []).map(g => ({ ...g, measureIndex: 0 })) }));
    // Compare musical content, independent of object key order and document IDs.
    const key = stableKey({ part, measures: copies.map(measure => ({
      timeSignature: measure.timeSignature,
      actions: measure.actions.map(action => action ? {
        ...action, articulation: action.articulation ?? 'normal', modifiers: [...(action.modifiers ?? [])].sort(),
        ...(action.legato ? { legatoMode: action.legatoMode ?? 'explicit' } : {}),
        ...(action.strum ? { strum: { ...action.strum, strings: Array.isArray(action.strum.strings) ? [...action.strum.strings].sort((a, b) => a - b) : action.strum.strings } } : {})
      } : null),
      actionGrips: (measure.actionGrips ?? []).map(grip => ({ actionIndex: grip.actionIndex, gripId: grip.gripId })).sort((a, b) => a.actionIndex - b.actionIndex)
    })) });
    const duplicate = [...this.snapshots.values()].find(entry => entry.kind === kind && entry.key === key);
    const entry: Snapshot = { id: duplicate?.id ?? this.nextId++, kind, preview, title, measures: copies, part, key };
    this.snapshots.set(entry.id, entry);
    const entries = [{ id: entry.id, kind, preview, title }, ...this.history().filter(item => item.id !== entry.id)];
    let count = 0;
    this.history.set(entries.filter(item => {
      if (item.kind !== kind || ++count <= HISTORY_LIMIT_PER_KIND) return true;
      this.snapshots.delete(item.id);
      return false;
    }));
  }

  read(id: number, kind: ClipboardKind): Measure[] | undefined {
    const entry = this.snapshots.get(id);
    return entry?.kind === kind ? entry.measures.map(m => cloneMeasure(m)) : undefined;
  }

  readPart(id: number): ClipboardPart | undefined {
    const entry = this.snapshots.get(id);
    return entry?.kind === 'part' && entry.part
      ? { ...entry.part, measures: entry.measures.map(measure => cloneMeasure(measure)) }
      : undefined;
  }

  remove(id: number): void {
    this.snapshots.delete(id);
    this.history.update(entries => entries.filter(entry => entry.id !== id));
  }
}

function describeAction(action: PlayingAction): string {
  const details: string[] = [...(action.articulation && action.articulation !== 'normal' ? [action.articulation] : []), ...(action.modifiers ?? [])];
  if (action.strum) {
    const strings = action.strum.strings;
    const range = typeof strings === 'string' ? strings : Array.isArray(strings)
      ? `strings ${strings.map(index => 6 - index).join(', ')}`
      : `${strings.from} to ${strings.to}`;
    details.push(action.strum.direction === 'D' ? 'down' : 'up', range);
  }
  for (const note of action.pick ?? []) {
    details.push(note.mode === 'explicit'
      ? `string ${6 - note.string}, fret ${note.fret}`
      : `${note.string}, ${note.anchor}${'fretOffset' in note ? ` ${signedOffset(note.fretOffset)}` : ''}`);
  }
  const legato = action.legato;
  if (legato) {
    if ('toFret' in legato) details.push(`string ${6 - legato.string}, to fret ${legato.toFret}`);
    else details.push(`${legato.string}, to ${legato.target.anchor}${'fretOffset' in legato.target ? ` ${signedOffset(legato.target.fretOffset)}` : ''}`);
  }
  if (action.slide) details.push(`all fretted strings ${signedOffset(action.slide.fretOffset)}`);
  if (action.percussive) details.push(action.percussive.technique);
  return details.join(' · ');
}

/** JSON data with deterministic property ordering, omitting absent optional values. */
function stableKey(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) => item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);
}

function signedOffset(offset: number): string {
  return `${offset >= 0 ? '+' : ''}${offset}`;
}
