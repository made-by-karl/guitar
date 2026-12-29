import { A11yModule } from '@angular/cdk/a11y';
import { Component, computed, ElementRef, HostListener, Inject, inject, ViewChild } from '@angular/core';
import { PlayingActionsComponent } from '@/app/features/patterns/ui/playing-actions/playing-actions.component';
import { PlayingTechniqueBadgeComponent } from '@/app/features/patterns/ui/playing-technique-badge/playing-technique-badge.component';
import { ClipboardKind, MusicClipboardService } from '@/app/core/services/music-clipboard.service';
import { MODAL_DATA, MODAL_REF, ModalComponent, ModalDataComponent, ModalRef } from '@/app/core/services/modal.service';

@Component({
  selector: 'app-clipboard-picker', standalone: true, imports: [A11yModule, PlayingActionsComponent, PlayingTechniqueBadgeComponent],
  templateUrl: './clipboard-picker.component.html', styleUrl: './clipboard-picker.component.scss'
})
export class ClipboardPickerComponent implements ModalComponent<number | undefined>, ModalDataComponent<{ kind: ClipboardKind }> {
  readonly clipboard = inject(MusicClipboardService);
  @ViewChild('closeButton') private closeButton?: ElementRef<HTMLButtonElement>;
  remove(id: number): void { this.clipboard.remove(id); this.closeButton?.nativeElement.focus(); }
  readonly entries = computed(() => this.clipboard.entries().filter(entry => entry.kind === this.data.kind).map(entry => {
    const measures = this.clipboard.read(entry.id, entry.kind) ?? [];
    const action = entry.kind === 'action' ? measures[0]?.actions[0] : undefined;
    if (action) {
      // Give the isolated action staff space on both sides without changing its paste position.
      const measure = measures[0];
      measures[0] = { ...measure, actions: [null, action, null],
        actionGrips: measure.actionGrips?.map(grip => ({ ...grip, actionIndex: 1 })) };
    }
    return { ...entry, measures, action,
      contextNote: action && !measures[0].actionGrips?.length ? 'Inherits destination grip' : undefined,
      contexts: measures.map(measure => ({ timeSignature: measure.timeSignature, actionGrips: measure.actionGrips })) };
  }));
  constructor(@Inject(MODAL_REF) public modalRef: ModalRef<number | undefined>, @Inject(MODAL_DATA) public data: { kind: ClipboardKind }) {}
  @HostListener('keydown.escape', ['$event']) dismiss(event: Event): void { event.stopPropagation(); this.modalRef.close(); }
}
