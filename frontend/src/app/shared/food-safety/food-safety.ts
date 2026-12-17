import { Component, computed, input } from '@angular/core';

export type FoodSafetyContext = 'creation' | 'listing' | 'detail';

@Component({
  selector: 'app-food-safety',
  standalone: true,
  templateUrl: './food-safety.html',
  styleUrl: './food-safety.scss',
})
export class FoodSafety {
  readonly context = input<FoodSafetyContext>('detail');

  readonly storageInstructions =
    input<string | null | undefined>(null);

  readonly allergenInfo =
    input<string | null | undefined>(null);

  readonly isCreation = computed(
    () => this.context() === 'creation'
  );

  readonly storageText = computed(
    () => this.storageInstructions()?.trim()
      || 'Not provided by the donor.'
  );

  readonly allergenText = computed(
    () => this.allergenInfo()?.trim()
      || 'Not provided by the donor.'
  );
}
