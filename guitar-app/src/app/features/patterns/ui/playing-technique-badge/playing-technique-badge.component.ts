import { Component, input } from '@angular/core';
import { PlayingAction } from '@/app/features/patterns/services/playing-patterns.model';

@Component({
  selector: 'app-playing-technique-badge',
  standalone: true,
  templateUrl: './playing-technique-badge.component.html',
  styleUrl: './playing-technique-badge.component.scss'
})
export class PlayingTechniqueBadgeComponent {
  readonly action = input.required<PlayingAction>();
  readonly showDirection = input(true);
}
