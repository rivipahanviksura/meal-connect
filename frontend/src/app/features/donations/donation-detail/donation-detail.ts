import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { DonationDetailApi, ApiErrorState } from '../services/donation-detail-api';
import { DonationDetail } from '../models/donation-detail.model';

@Component({
  selector: 'app-donation-detail',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './donation-detail.html',
  styleUrl: './donation-detail.scss',
})
export class DonationDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly donationApi = inject(DonationDetailApi);

  readonly donation = signal<DonationDetail | null>(null);
  readonly loading = signal<boolean>(true);
  readonly error = signal<ApiErrorState | null>(null);

  readonly isUnavailableOrExpired = computed(() => {
    const current = this.donation();
    if (!current) return false;
    const status = current.status.toLowerCase();
    return (
      ['expired', 'completed', 'cancelled', 'unavailable'].includes(status) ||
      current.remaining_quantity <= 0
    );
  });

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.loadDonation(id);
    } else {
      this.loading.set(false);
      this.error.set({
        status: 400,
        title: 'Invalid Donation Link',
        message: 'No donation ID was provided in the URL.',
      });
    }
  }

  retryLoad(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.loadDonation(id);
    }
  }

  loadDonation(id: string): void {
    this.loading.set(true);
    this.error.set(null);

    this.donationApi.getDonationById(id).subscribe({
      next: (data) => {
        this.donation.set(data);
        this.loading.set(false);
      },
      error: (err: ApiErrorState) => {
        this.error.set(err);
        this.loading.set(false);
      },
    });
  }
}
