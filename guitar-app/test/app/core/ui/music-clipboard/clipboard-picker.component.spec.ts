import { TestBed } from '@angular/core/testing';
import { InteractivityChecker } from '@angular/cdk/a11y';
import { MusicClipboardService } from '@/app/core/services/music-clipboard.service';
import { MODAL_DATA, MODAL_REF } from '@/app/core/services/modal.service';
import { ClipboardPickerComponent } from '@/app/core/ui/music-clipboard/clipboard-picker.component';
import { PlayingAction } from '@/app/features/patterns/services/playing-patterns.model';

describe('ClipboardPickerComponent', () => {
  it('draws a relative action with its copied grip while preserving the original paste position', async () => {
    const close = jest.fn();
    await TestBed.configureTestingModule({
      imports: [ClipboardPickerComponent],
      providers: [
        { provide: InteractivityChecker, useValue: { isFocusable: () => true, isTabbable: () => true } },
        { provide: MODAL_DATA, useValue: { kind: 'action' } },
        { provide: MODAL_REF, useValue: { close } }
      ]
    }).compileComponents();
    const clipboard = TestBed.inject(MusicClipboardService);
    const action: PlayingAction = { technique: 'pick', articulation: 'palm-mute', modifiers: ['accent'],
      pick: [{ mode: 'relative', string: 'top', anchor: 'grip-note', fretOffset: 1 }] };
    clipboard.copyAction(action, { measureIndex: 0, actionIndex: 0, gripId: 'x|3|2|o|1|o', name: 'C' });
    const id = clipboard.entries()[0].id;
    const original = clipboard.read(id, 'action');
    const fixture = TestBed.createComponent(ClipboardPickerComponent);
    fixture.detectChanges();

    const image: HTMLElement = fixture.nativeElement.querySelector('.clipboard-action-preview');
    expect(image.querySelector('.pick-label')?.textContent).toBe('1');
    expect(image.textContent).toContain('PM');
    expect(image.textContent).toContain('C');
    expect(fixture.nativeElement.querySelector('.clipboard-description').textContent.trim()).toBe('pick');
    expect(fixture.nativeElement.querySelector('.clipboard-choice').getAttribute('aria-label')).toContain('palm-mute · accent');
    expect(clipboard.read(id, 'action')).toEqual(original);
    expect(clipboard.read(id, 'action')![0].actions).toEqual([action]);
    expect(clipboard.read(id, 'action')![0].actionGrips![0].actionIndex).toBe(0);

    image.click();
    expect(close).toHaveBeenCalledWith(id);

    clipboard.copyAction({ technique: 'strum', strum: { direction: 'D', strings: 'all' } }, undefined);
    fixture.detectChanges();
    const strum: HTMLElement = fixture.nativeElement.querySelector('.clipboard-action-choice');
    expect(strum.querySelector('.strum-stem')).not.toBeNull();
    expect(strum.querySelector('.clipboard-description')?.textContent?.trim()).toBe('strum Inherits destination grip');
    expect(strum.querySelector('app-playing-technique-badge .bi-arrow-down')).toBeNull();
    expect(strum.getAttribute('aria-label')).toContain('down · all');
  });
});
