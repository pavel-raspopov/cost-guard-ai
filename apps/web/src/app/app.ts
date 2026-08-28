import { Component, signal } from '@angular/core';
import { formatUsd, usdToMicroUsd } from '@costguard/shared';

@Component({
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App {
  protected readonly title = signal('CostGuard AI');
  protected readonly exampleSpend = signal(formatUsd(usdToMicroUsd('12.3401')));
}
