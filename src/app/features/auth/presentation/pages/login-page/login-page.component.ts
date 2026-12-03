import { loginSessionMessage } from '../../../infrastructure/session-policy';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, QueryList, ViewChild, ViewChildren, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { InputCaseDirective } from '../../../../../shared/directives/input-case.directive';
import { ActivatedRoute, Router } from '@angular/router';
import { RequestVerificationUseCase } from '../../../application/request-verification.use-case';
import { VerifyAccessCodeUseCase } from '../../../application/verify-access-code.use-case';
import { AccessCredentials, VerificationChallenge, VerificationChannel } from '../../../domain/models/auth.model';
import { ASSETS } from '../../../../../core/constants/assets';
import { APP_INFO } from '../../../../../core/constants/app-info';
import { AnimatedWaveBackgroundComponent } from '../../../../../shared/ui/animated-wave-background/animated-wave-background.component';
import { CaptchaService } from '../../../infrastructure/captcha.service';
import { TermsAcceptanceService } from '../../../infrastructure/terms-acceptance.service';
import { GetCurrentSessionUseCase } from '../../../application/get-current-session.use-case';
import { TermsModalComponent } from '../../components/terms-modal/terms-modal.component';

type LoginStep = 'credentials' | 'verification';
type CodeControlName = 'd1' | 'd2' | 'd3' | 'd4' | 'd5' | 'd6';

interface VerificationOption {
  value: VerificationChannel;
  label: string;
  icon: string;
}

@Component({
  selector: 'app-login-page',
  standalone: true,
  imports: [ReactiveFormsModule, AnimatedWaveBackgroundComponent, InputCaseDirective, TermsModalComponent],
  templateUrl: './login-page.component.html',
  styleUrl: './login-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LoginPageComponent {
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly requestVerification = inject(RequestVerificationUseCase);
  private readonly verifyAccessCode = inject(VerifyAccessCodeUseCase);
  private readonly captchaService = inject(CaptchaService);
  private readonly router = inject(Router);
  private readonly activatedRoute = inject(ActivatedRoute);
  private readonly termsAcceptance = inject(TermsAcceptanceService);
  private readonly getCurrentSession = inject(GetCurrentSessionUseCase);
  private readonly destroyRef = inject(DestroyRef);
  private timerId: number | null = null;
  private readonly captchaTtlSeconds = 120;
  private captchaTimerId: number | null = null;
  private captchaExpiresAt = 0;
  private destroyed = false;
  private lastCredentials: AccessCredentials | null = null;

  @ViewChildren('codeInput') private codeInputs!: QueryList<ElementRef<HTMLInputElement>>;
  @ViewChild('credentialsFormElement') private credentialsFormElement?: ElementRef<HTMLFormElement>;
  @ViewChild('verificationFormElement') private verificationFormElement?: ElementRef<HTMLFormElement>;
  @ViewChild('authAlert') private authAlert?: ElementRef<HTMLElement>;
  @ViewChild('termsLink') private termsLink?: ElementRef<HTMLAnchorElement>;

  readonly assets = ASSETS;
  readonly appInfo = APP_INFO;
  readonly step = signal<LoginStep>('credentials');
  readonly termsAccepted = signal(this.termsAcceptance.isAccepted());
  readonly termsModalOpen = signal(false);
  readonly captchaId = signal('');
  readonly captchaImage = signal('');
  readonly captchaToken = signal<string | null>(null);
  readonly captchaLoading = signal(false);
  readonly captchaSecondsRemaining = signal(0);
  readonly captchaError = signal('');
  readonly challenge = signal<VerificationChallenge | null>(null);
  readonly secondsRemaining = signal(120);
  readonly busy = signal(false);
  readonly errorMessage = signal('');
  readonly sessionNotice = signal(loginSessionMessage(this.activatedRoute.snapshot.queryParamMap.get('sesion')));
  readonly resendSuccess = signal('');
  readonly codeControlNames: readonly CodeControlName[] = ['d1', 'd2', 'd3', 'd4', 'd5', 'd6'];

  readonly verificationOptions: readonly VerificationOption[] = [
    { value: 'telegram', label: 'Telegram', icon: ASSETS.icons.telegram },
    { value: 'email', label: 'Correo electrónico', icon: ASSETS.icons.mail },
    { value: 'sms', label: 'Mensaje SMS', icon: ASSETS.icons.sms }
  ];

  readonly credentialsForm = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    phone: ['', [Validators.required, Validators.pattern(/^\d{10}$/)]],
    channel: this.fb.control<VerificationChannel>('email', Validators.required),
    captcha: ['', [Validators.required, Validators.minLength(5), Validators.maxLength(5), Validators.pattern(/^[A-Z0-9]{5}$/)]]
  });

  readonly verificationForm = this.fb.group({
    d1: ['', [Validators.required, Validators.pattern(/^\d$/)]],
    d2: ['', [Validators.required, Validators.pattern(/^\d$/)]],
    d3: ['', [Validators.required, Validators.pattern(/^\d$/)]],
    d4: ['', [Validators.required, Validators.pattern(/^\d$/)]],
    d5: ['', [Validators.required, Validators.pattern(/^\d$/)]],
    d6: ['', [Validators.required, Validators.pattern(/^\d$/)]]
  });

  constructor() {
    const onVisibilityChange = () => {
      if (!document.hidden) this.updateCaptchaTimer();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.stopTimer();
      this.stopCaptchaTimer();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    });
    const subscription = this.activatedRoute.queryParamMap.subscribe(params => this.sessionNotice.set(loginSessionMessage(params.get('sesion'))));
    this.destroyRef.onDestroy(() => subscription.unsubscribe());
    this.applyChannelRules(this.credentialsForm.controls.channel.value);
    // El formulario se muestra normalmente: el modal sólo abre al pulsar el enlace.
    void this.refreshCaptcha();
  }

  openTerms(event: MouseEvent): void {
    event.preventDefault();
    this.termsModalOpen.set(true);
  }

  closeTerms(): void {
    this.termsModalOpen.set(false);
    if (!this.termsAcceptance.isAccepted()) {
      this.errorMessage.set('Debes leer y aceptar los términos y condiciones antes de continuar.');
    }
    this.focusTermsLink();
  }

  acceptTerms(): void {
    this.termsAcceptance.accept();
    this.termsAccepted.set(true);
    this.termsModalOpen.set(false);
    if (this.errorMessage() === 'Debes leer y aceptar los términos y condiciones antes de continuar.') {
      this.errorMessage.set('');
    }

    // Una sesión existente también queda bloqueada tras cambio de versión.
    if (this.getCurrentSession.execute()) {
      const requested = this.activatedRoute.snapshot.queryParamMap.get('returnUrl');
      const destination = requested?.startsWith('/') && !requested.startsWith('//') ? requested : '/panel-registro';
      void this.router.navigateByUrl(destination, { replaceUrl: true });
    } else {
      // No volver a generar un captcha ya introducido por el usuario.
      if (!this.captchaId() && !this.captchaLoading()) void this.refreshCaptcha();
      this.focusTermsLink();
    }
  }

  private focusTermsLink(): void {
    window.setTimeout(() => this.termsLink?.nativeElement.focus(), 0);
  }

  currentChannel(): VerificationChannel {
    return this.credentialsForm.controls.channel.value;
  }


  async submitCredentials(): Promise<void> {
    if (this.destroyed || this.busy() || this.captchaLoading() || this.step() !== 'credentials') return;
    // Comprobar la vigencia real, incluso si la pestaña estuvo inactiva.
    if (!this.captchaId() || Date.now() >= this.captchaExpiresAt) {
      await this.loadCaptcha(false);
      return;
    }
    this.sessionNotice.set('');
    if (!this.termsAcceptance.isAccepted()) {
      this.termsAccepted.set(false);
      this.errorMessage.set('Debes leer y aceptar los términos y condiciones antes de continuar.');
      this.focusAlert();
      return;
    }
    this.errorMessage.set('');
    this.resendSuccess.set('');
    this.credentialsForm.markAllAsTouched();

    if (this.credentialsForm.invalid) {
      this.focusInvalidField('credentials');
      return;
    }

    const captchaId = this.captchaId();
    const captchaAnswer = this.credentialsForm.controls.captcha.value.trim().toUpperCase();
    if (!captchaId || !/^[A-Z0-9]{5}$/.test(captchaAnswer)) {
      this.credentialsForm.controls.captcha.setErrors({ invalidCaptcha: true });
      this.errorMessage.set('El captcha debe contener exactamente 5 caracteres alfanuméricos.');
      this.focusAlert();
      return;
    }

    const value = this.credentialsForm.getRawValue();
    const credentials: AccessCredentials = {
      email: value.email.trim().toLowerCase(),
      phone: value.phone,
      channel: value.channel
    };

    this.busy.set(true);
    try {
      const captchaValidation = await this.captchaService.validar(captchaId, captchaAnswer);
      if (!captchaValidation.ok) {
        this.credentialsForm.controls.captcha.setErrors({ invalidCaptcha: true });
        this.errorMessage.set('El código captcha no coincide.');
        this.focusAlert();
        await this.loadCaptcha(false);
        return;
      }
      this.captchaToken.set(captchaValidation.token);

      const challenge = await this.requestVerification.execute(credentials);
      this.lastCredentials = credentials;
      this.challenge.set(challenge);
      this.verificationForm.reset({ d1: '', d2: '', d3: '', d4: '', d5: '', d6: '' });
      this.step.set('verification');
      this.stopCaptchaTimer();
      this.captchaExpiresAt = 0;
      this.captchaSecondsRemaining.set(0);
      this.secondsRemaining.set(challenge.ttlSeconds);
      this.startTimer(challenge.expiresAt);
      window.setTimeout(() => this.codeInputs.first?.nativeElement.focus(), 0);
    } catch (error) {
      this.errorMessage.set(this.errorText(error, 'No fue posible solicitar el código de verificación.'));
      this.focusAlert();
      // El servidor pudo haber consumido el reto antes del error.
      await this.loadCaptcha(false);
    } finally {
      this.busy.set(false);
      this.updateCaptchaTimer();
    }
  }

  async submitVerification(): Promise<void> {
    if (!this.termsAcceptance.isAccepted()) {
      this.termsAccepted.set(false);
      this.errorMessage.set('Debes leer y aceptar los términos y condiciones antes de continuar.');
      this.focusAlert();
      return;
    }
    this.errorMessage.set('');
    this.resendSuccess.set('');
    this.verificationForm.markAllAsTouched();
    const challenge = this.challenge();

    if (!challenge || this.verificationForm.invalid) {
      this.focusInvalidField('verification');
      return;
    }

    const code = this.codeControlNames
      .map(name => this.verificationForm.controls[name].value)
      .join('');

    this.busy.set(true);
    try {
      await this.verifyAccessCode.execute(challenge.id, code);
      await this.router.navigateByUrl('/panel-registro', { replaceUrl: true });
    } catch (error) {
      this.errorMessage.set(this.errorText(error, 'No fue posible verificar el código.'));
      this.focusAlert();
    } finally {
      this.busy.set(false);
    }
  }

  async resendCode(): Promise<void> {
    if (!this.termsAcceptance.isAccepted()) {
      this.termsAccepted.set(false);
      this.errorMessage.set('Debes leer y aceptar los términos y condiciones antes de continuar.');
      this.focusAlert();
      return;
    }
    if (!this.lastCredentials || this.busy()) return;

    this.errorMessage.set('');
    this.resendSuccess.set('');
    this.busy.set(true);
    try {
      const challenge = await this.requestVerification.execute(this.lastCredentials);
      this.challenge.set(challenge);
      this.verificationForm.reset({ d1: '', d2: '', d3: '', d4: '', d5: '', d6: '' });
      this.secondsRemaining.set(challenge.ttlSeconds);
      this.startTimer(challenge.expiresAt);
      this.resendSuccess.set('Se envió un nuevo código de verificación.');
      this.codeInputs.first?.nativeElement.focus();
    } catch (error) {
      this.errorMessage.set(this.errorText(error, 'No fue posible reenviar el código.'));
      this.focusAlert();
    } finally {
      this.busy.set(false);
    }
  }

  async refreshCaptcha(): Promise<void> {
    if (this.busy()) return;
    await this.loadCaptcha(true);
  }

  private async loadCaptcha(clearError: boolean): Promise<void> {
    if (this.destroyed || this.step() !== 'credentials' || this.captchaLoading()) return;
    this.stopCaptchaTimer();
    this.captchaExpiresAt = 0;
    this.captchaSecondsRemaining.set(0);
    this.captchaLoading.set(true);
    this.captchaId.set('');
    this.captchaImage.set('');
    this.captchaToken.set(null);
    this.captchaError.set('');
    // Limpiar exclusivamente el CAPTCHA, sin marcar el nuevo reto como inválido.
    this.credentialsForm.controls.captcha.reset('');
    if (clearError) this.errorMessage.set('');

    try {
      const captcha = await this.captchaService.generar();
      if (this.destroyed || this.step() !== 'credentials') return;
      this.captchaId.set(captcha.id);
      this.captchaImage.set(captcha.imageSrc);
      this.startCaptchaTimer();
    } catch (error) {
      if (this.destroyed) return;
      this.captchaError.set(this.errorText(error, 'No fue posible generar el captcha.'));
    } finally {
      if (!this.destroyed) this.captchaLoading.set(false);
    }
  }

  formatCaptchaTimer(): string {
    const seconds = this.captchaSecondsRemaining();
    return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  }

  private startCaptchaTimer(): void {
    this.stopCaptchaTimer();
    this.captchaExpiresAt = Date.now() + this.captchaTtlSeconds * 1000;
    this.captchaSecondsRemaining.set(this.captchaTtlSeconds);
    this.captchaTimerId = window.setInterval(() => this.updateCaptchaTimer(), 1000);
  }

  private updateCaptchaTimer(): void {
    if (this.destroyed || this.step() !== 'credentials' || !this.captchaExpiresAt || this.captchaLoading()) return;
    const remaining = Math.max(0, Math.ceil((this.captchaExpiresAt - Date.now()) / 1000));
    this.captchaSecondsRemaining.set(remaining);
    if (remaining === 0) {
      this.stopCaptchaTimer();
      // No cambiar el ID mientras se valida. El finally reevalúa la vigencia.
      if (!this.busy()) void this.loadCaptcha(false);
    }
  }

  private stopCaptchaTimer(): void {
    if (this.captchaTimerId !== null) {
      window.clearInterval(this.captchaTimerId);
      this.captchaTimerId = null;
    }
  }

  selectChannel(channel: VerificationChannel): void {
    this.credentialsForm.controls.channel.setValue(channel);
    this.applyChannelRules(channel);
  }

  private applyChannelRules(_channel: VerificationChannel): void {
    const emailControl = this.credentialsForm.controls.email;
    const phoneControl = this.credentialsForm.controls.phone;
    emailControl.setValidators([Validators.required, Validators.email]);
    phoneControl.setValidators([Validators.required, Validators.pattern(/^\d{10}$/)]);
    emailControl.updateValueAndValidity({ emitEvent: false });
    phoneControl.updateValueAndValidity({ emitEvent: false });
  }

  onCodeInput(index: number, event: Event): void {
    const input = event.target as HTMLInputElement;
    const digits = input.value.replace(/\D/g, '');
    if (digits.length > 1) {
      this.fillCodeFrom(index, digits);
      return;
    }
    const digit = digits.slice(-1);
    const controlName = this.codeControlNames[index];
    if (!controlName) return;

    this.verificationForm.controls[controlName].setValue(digit);
    input.value = digit;
    if (digit && index < this.codeControlNames.length - 1) {
      this.codeInputs.get(index + 1)?.nativeElement.focus();
    }
  }

  onCodeKeydown(index: number, event: KeyboardEvent): void {
    const input = event.target as HTMLInputElement;
    if (event.key === 'Backspace' && !input.value && index > 0) {
      this.codeInputs.get(index - 1)?.nativeElement.focus();
    } else if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault();
      this.codeInputs.get(index - 1)?.nativeElement.focus();
    } else if (event.key === 'ArrowRight' && index < this.codeControlNames.length - 1) {
      event.preventDefault();
      this.codeInputs.get(index + 1)?.nativeElement.focus();
    }
  }

  onCodePaste(index: number, event: ClipboardEvent): void {
    const digits = (event.clipboardData?.getData('text') ?? '').replace(/\D/g, '');
    if (!digits) return;
    event.preventDefault();
    this.fillCodeFrom(index, digits);
  }

  private fillCodeFrom(index: number, digits: string): void {
    let lastIndex = index;
    for (let i = index; i < this.codeControlNames.length && i - index < digits.length; i++) {
      const control = this.codeControlNames[i];
      if (!control) break;
      const digit = digits[i - index] ?? '';
      this.verificationForm.controls[control].setValue(digit);
      const input = this.codeInputs.get(i)?.nativeElement;
      if (input) input.value = digit;
      lastIndex = i;
    }
    this.codeInputs.get(Math.min(lastIndex + 1, this.codeControlNames.length - 1))?.nativeElement.focus();
  }

  formatTimer(): string {
    const seconds = Math.max(0, this.secondsRemaining());
    const minutes = Math.floor(seconds / 60);
    return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
  }

  destinationText(): string {
    const challenge = this.challenge();
    if (!challenge) return '';
    if (challenge.channel === 'telegram') return `tu cuenta de Telegram asociada a ${challenge.destinationHint}`;
    if (challenge.channel === 'sms') return `el número ${challenge.destinationHint}`;
    return challenge.destinationHint;
  }


  private startTimer(expiresAt: string): void {
    this.stopTimer();
    const update = () => {
      const remaining = Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 1000));
      this.secondsRemaining.set(remaining);
      if (remaining === 0) this.stopTimer();
    };
    update();
    this.timerId = window.setInterval(update, 1000);
  }

  private stopTimer(): void {
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  private focusInvalidField(step: LoginStep): void {
    window.setTimeout(() => {
      const form = step === 'credentials' ? this.credentialsFormElement : this.verificationFormElement;
      form?.nativeElement.querySelector<HTMLInputElement>('input[aria-invalid="true"]')?.focus();
    }, 0);
  }

  private focusAlert(): void {
    window.setTimeout(() => this.authAlert?.nativeElement.focus(), 0);
  }

  private errorText(error: unknown, fallback: string): string {
    return error instanceof Error && error.message ? error.message : fallback;
  }
}
