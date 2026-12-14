import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FoodSafety } from './food-safety';

describe('FoodSafety', () => {
  let fixture: ComponentFixture<FoodSafety>;
  let element: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FoodSafety],
    }).compileComponents();

    fixture = TestBed.createComponent(FoodSafety);
    element = fixture.nativeElement;
    fixture.detectChanges();
  });

  function text(): string {
    return (element.textContent ?? '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function setDonation(
    storage: string | null | undefined,
    allergen: string | null | undefined
  ): void {
    fixture.componentRef.setInput(
      'storageInstructions', storage
    );

    fixture.componentRef.setInput(
      'allergenInfo', allergen
    );

    fixture.detectChanges();
  }

  it('should create the component', () => {
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should display the safety heading', () => {
    expect(text()).toContain('Food safety information');
  });

  it('should display storage instructions', () => {
    setDonation('Keep refrigerated.', null);

    expect(text()).toContain('Keep refrigerated.');
  });

  it('should display allergen information', () => {
    setDonation(null, 'Contains milk and wheat.');

    expect(text()).toContain('Contains milk and wheat.');
  });

  it('should handle missing storage information', () => {
    setDonation(null, 'Contains milk.');

    const fields = element.querySelectorAll('dd');

    expect(fields[0].textContent?.trim())
      .toBe('Not provided by the donor.');
  });

  it('should handle missing allergen information', () => {
    setDonation('Keep refrigerated.', undefined);

    const fields = element.querySelectorAll('dd');

    expect(fields[1].textContent?.trim())
      .toBe('Not provided by the donor.');
  });

  it('should handle empty strings', () => {
    setDonation('', '');

    const fields = element.querySelectorAll('dd');

    expect(fields[0].textContent?.trim())
      .toBe('Not provided by the donor.');

    expect(fields[1].textContent?.trim())
      .toBe('Not provided by the donor.');
  });

  it('should handle whitespace-only information', () => {
    setDonation('   ', '   ');

    const fields = element.querySelectorAll('dd');

    expect(fields[0].textContent?.trim())
      .toBe('Not provided by the donor.');

    expect(fields[1].textContent?.trim())
      .toBe('Not provided by the donor.');
  });

  it('should display guidance in creation mode', () => {
    fixture.componentRef.setInput('context', 'creation');
    fixture.detectChanges();

    expect(text()).toContain(
      'Describe known storage'
    );

    expect(text()).toContain(
      'Provide known allergens'
    );

    expect(element.querySelector('dl')).toBeNull();
  });

  it('should display the creation safety caveat', () => {
    fixture.componentRef.setInput('context', 'creation');
    fixture.detectChanges();

    expect(text()).toContain(
      'Donate only food that is safe to distribute.'
    );

    expect(text()).toContain(
      'Missing allergen information does not mean allergen-free.'
    );
  });

  it('should enable compact mode for listings', () => {
    fixture.componentRef.setInput('context', 'listing');
    fixture.detectChanges();

    expect(
      element.querySelector('.food-safety.compact')
    ).not.toBeNull();
  });

  it('should display safety fields in listing mode', () => {
    fixture.componentRef.setInput('context', 'listing');

    setDonation(
      'Keep chilled.',
      'Contains eggs.'
    );

    expect(text()).toContain('Keep chilled.');
    expect(text()).toContain('Contains eggs.');
    expect(text()).toContain('Food safety notice');
  });

  it('should display safety fields in detail mode', () => {
    fixture.componentRef.setInput('context', 'detail');

    setDonation(
      'Keep refrigerated.',
      'Contains peanuts.'
    );

    expect(text()).toContain('Keep refrigerated.');
    expect(text()).toContain('Contains peanuts.');

    expect(
      element.querySelector('.food-safety.compact')
    ).toBeNull();
  });

  it('should display the recipient safety caveat', () => {
    expect(text()).toContain(
      'Missing allergen information does not mean allergen-free.'
    );

    expect(text()).toContain(
      'Do not accept food if its safety cannot be established.'
    );
  });

  it('should react to updated donation information', () => {
    setDonation('Keep chilled.', 'Contains milk.');

    expect(text()).toContain('Contains milk.');

    setDonation('Keep frozen.', 'Contains eggs.');

    expect(text()).toContain('Keep frozen.');
    expect(text()).toContain('Contains eggs.');
    expect(text()).not.toContain('Contains milk.');
  });

  it('should provide accessible safety section labels', () => {
    expect(
      element.querySelector(
        'section[aria-label="Food safety information"]'
      )
    ).not.toBeNull();

    expect(
      element.querySelector(
        'aside[aria-label="Food safety notice"]'
      )
    ).not.toBeNull();
  });

  it('should render donor content as text rather than HTML', () => {
    setDonation(
      '<img src=x onerror=alert(1)>',
      '<script>alert(1)</script>'
    );

    expect(element.querySelector('img')).toBeNull();
    expect(element.querySelector('script')).toBeNull();

    expect(text()).toContain(
      '<script>alert(1)</script>'
    );
  });
});

describe('FoodSafety disclaimer coverage', () => {
  let fixture: ComponentFixture<FoodSafety>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FoodSafety],
    }).compileComponents();

    fixture = TestBed.createComponent(FoodSafety);
  });

  function renderedText(
    context: 'creation' | 'listing' | 'detail'
  ): string {
    fixture.componentRef.setInput('context', context);
    fixture.detectChanges();

    return (fixture.nativeElement.textContent ?? '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  for (const context of [
    'creation', 'listing', 'detail'
  ] as const) {
    it(`should display the disclaimer in ${context} mode`, () => {
      expect(renderedText(context)).toContain(
        'Meal Connect does not inspect, certify, or guarantee food safety.'
      );
    });
  }

  it('should explain the importance of checking the pickup deadline', () => {
    expect(renderedText('detail')).toContain(
      'pickup deadline'
    );
  });

  it('should encourage proper food-handling practices', () => {
    expect(renderedText('creation')).toContain(
      'Follow proper food-handling and storage practices.'
    );
  });
});
