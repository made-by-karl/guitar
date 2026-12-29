import { TestBed } from '@angular/core/testing';
import { MusicClipboardService } from '@/app/core/services/music-clipboard.service';
import { Measure, PlayingAction } from '@/app/features/patterns/services/playing-patterns.model';
import { resolveNotationGrip } from '@/app/features/patterns/services/playing-pattern-notation-resolver';

const grip = { measureIndex: 0, actionIndex: 3, gripId: 'x|3|2|o|1|o', name: 'C' };
function richMeasure(): Measure {
  return { timeSignature: '6/8', actions: [
    null, { technique: 'pick', articulation: 'palm-mute', modifiers: ['accent'], pick: [{ mode: 'relative', string: 'top', anchor: 'grip-note', fretOffset: 2 }] },
    { technique: 'hammer-on', legatoMode: 'relative', legato: { string: 'top', target: { anchor: 'grip-note', fretOffset: 1 } } },
    { technique: 'strum', strum: { direction: 'D', strings: [0, 2, 4] }, articulation: 'dead-note' },
    { technique: 'slide', slide: { fretOffset: 2 } },
    { technique: 'percussive', percussive: { technique: 'string-slap' } }, ...Array(6).fill(null)
  ], actionGrips: [{ ...grip }] };
}

describe('MusicClipboardService', () => {
  it('refreshes duplicate actions by content and property ordering', () => {
    const clipboard = new MusicClipboardService();
    clipboard.copyAction({ technique: 'strum', strum: { direction: 'D', strings: [0, 2] } }, grip);
    const id = clipboard.entries()[0].id;
    clipboard.copyAction({ technique: 'pick', pick: [{ mode: 'explicit', string: 0, fret: 3 }] }, undefined);
    clipboard.copyAction({ strum: { strings: [2, 0], direction: 'D' }, technique: 'strum', articulation: 'normal', modifiers: [] }, { ...grip, measureIndex: 5, actionIndex: 7 });
    expect(clipboard.entries()).toHaveLength(2);
    expect(clipboard.entries()[0]).toMatchObject({ id, title: 'strum' });
    clipboard.copyAction({ technique: 'strum', strum: { direction: 'U', strings: [0, 2] } }, grip);
    clipboard.copyAction({ technique: 'strum', strum: { direction: 'D', strings: [0, 2] } }, undefined);
    expect(clipboard.entries()).toHaveLength(4);
  });

  it('deduplicates whole measure selections while keeping distinct content and order', () => {
    const clipboard = new MusicClipboardService();
    clipboard.copyMeasures([richMeasure()]);
    const id = clipboard.entries()[0].id;
    clipboard.copyMeasures([richMeasure()]);
    expect(clipboard.entries()).toHaveLength(1);
    expect(clipboard.entries()[0].id).toBe(id);
    const different = richMeasure();
    different.actions[0] = { technique: 'percussive', percussive: { technique: 'body-knock' } };
    clipboard.copyMeasures([richMeasure(), different]);
    clipboard.copyMeasures([different, richMeasure()]);
    expect(clipboard.entries()).toHaveLength(3);
  });

  it('keeps the ten most recently copied entries per type and releases evicted payloads', () => {
    const clipboard = new MusicClipboardService();
    const oldest: Partial<Record<'action' | 'measures' | 'part', number>> = {};
    let secondAction = 0;
    for (let fret = 0; fret < 10; fret++) {
      clipboard.copyAction({ technique: 'pick', pick: [{ mode: 'explicit', string: 0, fret }] }, undefined);
      if (fret === 0) oldest.action = clipboard.entries()[0].id;
      if (fret === 1) secondAction = clipboard.entries()[0].id;
      clipboard.copyMeasures([{ timeSignature: '4/4', actions: [{ technique: 'slide', slide: { fretOffset: fret } }] }]);
      if (fret === 0) oldest.measures = clipboard.entries()[0].id;
      clipboard.copyPart({ id: `p${fret}`, section: `Part ${fret}`, notes: '', measures: [] });
      if (fret === 0) oldest.part = clipboard.entries()[0].id;
    }
    clipboard.copyAction({ technique: 'pick', pick: [{ mode: 'explicit', string: 0, fret: 0 }] }, undefined);
    clipboard.copyAction({ technique: 'pick', pick: [{ mode: 'explicit', string: 0, fret: 10 }] }, undefined);
    expect(clipboard.read(oldest.action!, 'action')).toBeDefined();
    expect(clipboard.read(secondAction, 'action')).toBeUndefined();
    expect(clipboard.read(oldest.measures!, 'measures')).toBeDefined();
    expect(clipboard.readPart(oldest.part!)).toBeDefined();
    clipboard.copyMeasures([{ timeSignature: '3/4', actions: [] }]);
    clipboard.copyPart({ id: 'p10', section: 'Part 10', notes: '', measures: [] });
    expect(clipboard.read(oldest.measures!, 'measures')).toBeUndefined();
    expect(clipboard.readPart(oldest.part!)).toBeUndefined();
    for (const kind of ['action', 'measures', 'part']) expect(clipboard.entries().filter(entry => entry.kind === kind)).toHaveLength(10);
  });

  it('copies portable parts without document IDs or occurrence lyrics, with independent pastes', () => {
    const clipboard = new MusicClipboardService();
    const part = { id: 'part', section: 'Verse', notes: 'Play softly', lyrics: 'Occurrence lyrics', measures: [{ id: 'measure', measure: richMeasure() }] };
    clipboard.copyPart(part);
    const id = clipboard.entries()[0].id;
    clipboard.copyPart({ ...part, id: 'different', lyrics: 'Other lyrics', measures: [{ id: 'other', measure: richMeasure() }] });
    expect(clipboard.entries()).toHaveLength(1);
    expect(clipboard.entries()[0]).not.toHaveProperty('source');
    part.notes = 'Changed';
    part.measures[0].measure.actions.splice(0);
    const pasted = clipboard.readPart(id)!;
    expect(pasted).toEqual({ section: 'Verse', notes: 'Play softly', measures: [richMeasure()] });
    pasted.measures[0].actions.splice(0);
    pasted.notes = 'Edited paste';
    expect(clipboard.readPart(id)!.measures[0]).toEqual(richMeasure());
    expect(clipboard.readPart(id)!.notes).toBe('Play softly');
    clipboard.remove(id);
    expect(clipboard.readPart(id)).toBeUndefined();
  });

  it('retains independent history and complete deep snapshots through source edits and repeated pastes', () => {
    const clipboard = new MusicClipboardService();
    const source = richMeasure();
    const original = richMeasure();
    clipboard.copyMeasures([source]);
    const id = clipboard.entries()[0].id;
    source.actions[1]!.pick![0] = { mode: 'explicit', string: 1, fret: 12 };
    source.actions[2]!.legato = { string: 1, toFret: 9 };
    source.actionGrips![0].name = 'Changed';
    source.actions.splice(0);
    clipboard.copyAction({ technique: 'slide', slide: { fretOffset: -2 } }, undefined);
    expect(clipboard.entries().map(entry => entry.kind)).toEqual(['action', 'measures']);
    expect(clipboard.entries().every(entry => !('source' in entry))).toBe(true);
    expect(clipboard.read(id, 'action')).toBeUndefined();
    const paste = clipboard.read(id, 'measures')![0];
    expect(paste).toEqual(original);
    paste.actions[2]!.legato = { string: 0, toFret: 12 };
    (paste.actions[3]!.strum!.strings as number[]).push(5);
    paste.actions[4]!.slide!.fretOffset = 10;
    paste.actions[5]!.percussive!.technique = 'body-knock';
    expect(clipboard.read(id, 'measures')![0]).toEqual(original);
    clipboard.remove(id);
    expect(clipboard.read(id, 'measures')).toBeUndefined();
    expect(paste.actions).toHaveLength(12);
    expect(clipboard.entries()).toHaveLength(1);
  });

  it('keeps full explicit grip fingerings portable without a source library record and remaps action references', () => {
    const clipboard = new MusicClipboardService();
    const action: PlayingAction = { technique: 'pick', articulation: 'mute', modifiers: ['accent'], pick: [{ mode: 'explicit', string: 2, fret: 4 }] };
    clipboard.copyAction(action, { ...grip, measureIndex: 9, actionIndex: 12 });
    expect(clipboard.entries()[0].preview).toContain('string 4, fret 4');
    const paste = clipboard.read(clipboard.entries()[0].id, 'action')![0];
    expect(paste.actions[0]).toEqual(action);
    expect(paste.actionGrips).toEqual([{ ...grip, actionIndex: 0 }]);
    expect(resolveNotationGrip(paste.actionGrips![0].gripId)?.strings).toHaveLength(6);
    clipboard.copyAction({ technique: 'hammer-on', legatoMode: 'relative', legato: { string: 'top', target: { anchor: 'base-note' } } }, undefined);
    expect(clipboard.read(clipboard.entries()[0].id, 'action')![0].actionGrips).toEqual([]);
  });

  it('rejects unresolved explicit dependencies atomically without replacing history', () => {
    const clipboard = new MusicClipboardService();
    clipboard.copyMeasures([richMeasure()]);
    const original = clipboard.entries();
    const invalid = { ...richMeasure(), actionGrips: [{ ...grip, gripId: 'missing' }] };
    expect(() => clipboard.copyMeasures([richMeasure(), invalid])).toThrow('explicit grip');
    expect(clipboard.entries()).toEqual(original);
  });

  it('shares one root instance across editor injectors but starts empty in a new app session', () => {
    const clipboard = TestBed.inject(MusicClipboardService);
    clipboard.copyMeasures([richMeasure()]);
    expect(TestBed.inject(MusicClipboardService).entries()).toHaveLength(1);
    TestBed.resetTestingModule();
    expect(TestBed.inject(MusicClipboardService).entries()).toEqual([]);
  });
});
