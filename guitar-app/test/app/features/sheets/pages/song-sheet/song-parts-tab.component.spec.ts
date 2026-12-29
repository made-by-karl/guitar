import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { DialogService } from '@/app/core/services/dialog.service';
import { ModalService } from '@/app/core/services/modal.service';
import { NotificationService } from '@/app/core/services/notification.service';
import { MusicClipboardService } from '@/app/core/services/music-clipboard.service';
import { SongPartsTabComponent } from '@/app/features/sheets/pages/song-sheet/song-parts-tab/song-parts-tab.component';
import { SongSheetChoiceModalComponent } from '@/app/features/sheets/pages/song-sheet/song-sheet-choice-modal.component';
import { SongPartPlaybackService } from '@/app/features/sheets/services/song-part-playback.service';
import { SongSheetsService } from '@/app/features/sheets/services/song-sheets.service';
import { Measure, PlayingAction } from '@/app/features/patterns/services/playing-patterns.model';
import { ResolvedSongPartMeasure, SongSheetWithData } from '@/app/features/sheets/services/song-sheets.model';

function createMeasure(actions: (PlayingAction | null)[]): Measure {
  return {
    timeSignature: '4/4',
    actions
  };
}

describe('SongPartsTabComponent', () => {
  it('offers creation or paste only when parts are copied, respecting cancellation and draft guards', async () => {
    const notificationService = {
      success: jest.fn()
    };
    const addPart = jest.fn().mockResolvedValue(undefined);
    const show = jest.fn();
    const songPartPlaybackService = {
      getSnapshot: jest.fn(() => ({ type: 'none', status: 'idle' })),
      canPlaySongPart: jest.fn(() => true),
      canPlayMeasure: jest.fn(() => true),
      state$: of({ type: 'none', status: 'idle' }),
      playSongPart: jest.fn(),
      pauseSongPart: jest.fn(),
      resumeSongPart: jest.fn(),
      stopSongPart: jest.fn(),
      seekSongPartMeasure: jest.fn()
    };

    await TestBed.configureTestingModule({
      imports: [SongPartsTabComponent],
      providers: [
        { provide: SongSheetsService, useValue: { addPart, resolvePartMeasures: jest.fn(() => []) } },
        { provide: SongPartPlaybackService, useValue: songPartPlaybackService },
        { provide: DialogService, useValue: { confirm: jest.fn() } },
        { provide: ModalService, useValue: { show } },
        { provide: NotificationService, useValue: notificationService }
      ]
    }).compileComponents();

    const fixture = TestBed.createComponent(SongPartsTabComponent);
    fixture.componentRef.setInput('sheet', {
      id: 'sheet-1',
      name: 'Song',
      tuning: [],
      capodaster: 0,
      tempo: 80,
      links: [],
      grips: [],
      patterns: [],
      parts: [{ id: 'part-1', section: 'Intro', lyrics: 'Private occurrence lyrics', notes: 'Softly', measures: [{ id: 'm1', measure: createMeasure([{ technique: 'slide', slide: { fretOffset: 2 } }]) }] }],
      created: 0,
      updated: 0
    } satisfies SongSheetWithData);

    const emitSpy = jest.spyOn(fixture.componentInstance.changed, 'emit');
    const component = fixture.componentInstance;
    const clipboard = TestBed.inject(MusicClipboardService);

    await component.addPart();
    expect(component.editorInjector()).toBeDefined();
    expect(show).not.toHaveBeenCalled();
    await component.closeEditor();
    clipboard.copyAction({ technique: 'slide', slide: { fretOffset: 2 } }, undefined);
    await component.addPart();
    expect(component.editorInjector()).toBeDefined();
    expect(show).not.toHaveBeenCalled();
    await component.closeEditor();
    component.copyPart(0);

    expect(clipboard.entries().filter(entry => entry.kind === 'part')).toHaveLength(1);
    expect(emitSpy).not.toHaveBeenCalled();
    let choice: string | undefined;
    let entryId: number | undefined;
    show.mockImplementation(modal => ({ afterClosed: async () => modal === SongSheetChoiceModalComponent ? choice : entryId }));
    await component.addPart();
    expect(component.editorInjector()).toBeUndefined();
    expect(addPart).not.toHaveBeenCalled();
    expect(show).toHaveBeenLastCalledWith(SongSheetChoiceModalComponent, expect.objectContaining({ data: {
      title: 'Add Part', choices: [{ value: 'create-new', text: 'Create new part' }, { value: 'paste', text: 'Paste part…' }]
    } }));
    choice = 'create-new';
    await component.addPart();
    expect(component.editorInjector()).toBeDefined();
    expect(addPart).not.toHaveBeenCalled();
    await component.closeEditor();
    choice = 'paste';
    await component.addPart();
    expect(addPart).not.toHaveBeenCalled(); // Canceling the picker leaves the sheet alone.
    entryId = clipboard.entries().find(entry => entry.kind === 'part')!.id;
    const navigation = jest.spyOn(component, 'confirmNavigation').mockResolvedValue(false);
    await component.addPart();
    expect(addPart).not.toHaveBeenCalled();
    navigation.mockResolvedValue(true);
    await component.addPart();
    await component.addPart();
    const pasted = addPart.mock.calls[0][1];
    const repeated = addPart.mock.calls[1][1];
    expect(pasted).toMatchObject({ section: 'Intro', notes: 'Softly', measures: [{ measure: createMeasure([{ technique: 'slide', slide: { fretOffset: 2 } }]) }] });
    expect(pasted.lyrics).toBeUndefined();
    expect(pasted.id).not.toBe('part-1');
    expect(pasted.measures[0].id).not.toBe('m1');
    expect(pasted.id).not.toBe(repeated.id);
    expect(pasted.measures[0].id).not.toBe(repeated.measures[0].id);
    expect(pasted.measures[0].measure).not.toBe(repeated.measures[0].measure);
    expect(addPart).toHaveBeenCalledWith('sheet-1', pasted);
    expect(notificationService.success).toHaveBeenCalledWith('Pasted part "Intro"');
    expect(emitSpy).toHaveBeenCalled();
  });

  it('renders notes, lyrics and measure counts without a measure preview', async () => {
    const actions = Array(16).fill(null) as (PlayingAction | null)[];
    actions[0] = { technique: 'strum', strum: { direction: 'D', strings: 'all' } };
    actions[4] = { technique: 'strum', strum: { direction: 'U', strings: 'treble' } };
    const measure = createMeasure(actions);
    const resolvedMeasure: ResolvedSongPartMeasure = {
      measureId: 'measure-1',
      measureIndex: 0,
      measure: {
        ...measure,
        actionGrips: [
          { measureIndex: 0, actionIndex: 0, gripId: 'grip-g', name: 'G' },
          { measureIndex: 0, actionIndex: 4, gripId: 'grip-em', name: 'Em' }
        ]
      }
    };
    const songSheetsService = {
      resolvePartMeasures: jest.fn(() => [resolvedMeasure])
    };
    const songPartPlaybackService = {
      getSnapshot: jest.fn(() => ({ type: 'none', status: 'idle' })),
      canPlaySongPart: jest.fn(() => true),
      canPlayMeasure: jest.fn(() => true),
      state$: of({ type: 'none', status: 'idle' }),
      playSongPart: jest.fn(),
      pauseSongPart: jest.fn(),
      resumeSongPart: jest.fn(),
      stopSongPart: jest.fn(),
      seekSongPartMeasure: jest.fn()
    };

    await TestBed.configureTestingModule({
      imports: [SongPartsTabComponent],
      providers: [
        { provide: SongSheetsService, useValue: songSheetsService },
        { provide: SongPartPlaybackService, useValue: songPartPlaybackService },
        { provide: DialogService, useValue: { confirm: jest.fn() } },
        { provide: ModalService, useValue: { show: jest.fn() } },
        { provide: NotificationService, useValue: { success: jest.fn() } }
      ]
    }).compileComponents();

    const fixture = TestBed.createComponent(SongPartsTabComponent);
    fixture.componentRef.setInput('sheet', {
      id: 'sheet-1',
      name: 'Song',
      tuning: [],
      capodaster: 0,
      tempo: 80,
      links: [],
      grips: [],
      patterns: [{
        id: 'pattern-1',
        name: 'Country Boom-Chick',
        description: '',
        category: '',
        suggestedGenre: '',
        exampleSong: '',
        measures: [measure],
        actionGrips: [],
        createdAt: 0,
        updatedAt: 0
      }],
      parts: [{
        id: 'part-1',
        section: 'Intro',
        lyrics: 'Walk down slow',
        notes: 'Let the bass ring',
        measures: [{
          id: 'measure-1',
          measure: {
            ...measure,
            actionGrips: []
          }
        }]
      }],
      created: 0,
      updated: 0
    } satisfies SongSheetWithData);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Let the bass ring');
    expect(text).not.toContain('Walk down slow'); // Lyrics belong to occurrences.
    expect(text).toContain('1 measure(s)');
    expect(text).not.toContain('Country Boom-Chick');

    expect(fixture.nativeElement.querySelectorAll('app-playing-actions')).toHaveLength(0);
    expect(songSheetsService.resolvePartMeasures).not.toHaveBeenCalled();

  });

  it('renders empty measure parts without pattern warnings', async () => {
    const songSheetsService = {
      resolvePartMeasures: jest.fn(() => [])
    };
    const songPartPlaybackService = {
      getSnapshot: jest.fn(() => ({ type: 'none', status: 'idle' })),
      canPlaySongPart: jest.fn(() => true),
      canPlayMeasure: jest.fn(() => true),
      state$: of({ type: 'none', status: 'idle' }),
      playSongPart: jest.fn(),
      pauseSongPart: jest.fn(),
      resumeSongPart: jest.fn(),
      stopSongPart: jest.fn(),
      seekSongPartMeasure: jest.fn()
    };

    await TestBed.configureTestingModule({
      imports: [SongPartsTabComponent],
      providers: [
        { provide: SongSheetsService, useValue: songSheetsService },
        { provide: SongPartPlaybackService, useValue: songPartPlaybackService },
        { provide: DialogService, useValue: { confirm: jest.fn() } },
        { provide: ModalService, useValue: { show: jest.fn() } },
        { provide: NotificationService, useValue: { success: jest.fn() } }
      ]
    }).compileComponents();

    const fixture = TestBed.createComponent(SongPartsTabComponent);
    fixture.componentRef.setInput('sheet', {
      id: 'sheet-1',
      name: 'Song',
      tuning: [],
      capodaster: 0,
      tempo: 80,
      links: [],
      grips: [],
      patterns: [],
      parts: [{
        id: 'part-1',
        section: 'Intro',
        lyrics: '',
        notes: '',
        measures: []
      }],
      created: 0,
      updated: 0
    } satisfies SongSheetWithData);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('0 measure(s)');
    expect(fixture.nativeElement.textContent).not.toContain('missing pattern');
  });
});
