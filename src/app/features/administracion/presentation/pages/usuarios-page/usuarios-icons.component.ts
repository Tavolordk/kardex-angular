import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Geometrías originales de los iconos del diseño KARDEX-compartido (Figma 1218:792). */
@Component({
  selector: 'app-usuarios-icon',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    :host { display: inline-grid; place-items: center; }
    svg { display: block; width: var(--usuarios-icon-size, 18px); height: var(--usuarios-icon-size, 18px); }
  `],
  template: `
    @switch (name()) {
      @case ('info') {
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <path d="M9 8.25V12.75M9 5.25V5.325M16.5 9C16.5 10.9891 15.7098 12.8968 14.3033 14.3033C12.8968 15.7098 10.9891 16.5 9 16.5C7.01088 16.5 5.10322 15.7098 3.6967 14.3033C2.29018 12.8968 1.5 10.9891 1.5 9C1.5 7.01088 2.29018 5.10322 3.6967 3.6967C5.10322 2.29018 7.01088 1.5 9 1.5C10.9891 1.5 12.8968 2.29018 14.3033 3.6967C15.7098 5.10322 16.5 7.01088 16.5 9Z" stroke="#5D6B7E" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      }
      @case ('user') {
        <svg width="22" height="22" viewBox="0 0 22 22" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <path d="M18.3333 19.25V17.4167C18.3333 15.7149 17.6573 14.0828 16.4539 12.8794C15.2506 11.676 13.6185 11 11.9167 11C10.2149 11 8.58276 11.676 7.3794 12.8794C6.17604 14.0828 5.5 15.7149 5.5 17.4167V19.25M15.5833 6.41667C15.5833 7.38913 15.197 8.32176 14.5094 9.00939C13.8218 9.69703 12.8891 10.0833 11.9167 10.0833C10.9442 10.0833 10.0116 9.69703 9.32394 9.00939C8.63631 8.32176 8.25 7.38913 8.25 6.41667C8.25 5.44421 8.63631 4.51158 9.32394 3.82394C10.0116 3.13631 10.9442 2.75 11.9167 2.75C12.8891 2.75 13.8218 3.13631 14.5094 3.82394C15.197 4.51158 15.5833 5.44421 15.5833 6.41667Z" stroke="#5D6B7E" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      }
      @case ('edit-large') {
        <svg width="22" height="22" viewBox="0 0 22 22" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <path d="M13.75 4.58333L17.4167 8.24999M3.66669 18.3333L7.33335 17.4167L18.3334 6.41666C18.8196 5.93043 19.0927 5.27096 19.0927 4.58333C19.0927 3.89569 18.8196 3.23622 18.3334 2.74999C17.8471 2.26376 17.1877 1.9906 16.5 1.9906C15.8124 1.9906 15.1529 2.26376 14.6667 2.74999L3.66669 13.75V18.3333Z" stroke="#5D6B7E" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      }
      @case ('shield') {
        <svg width="22" height="22" viewBox="0 0 22 22" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <path d="M7.33329 11L10.0833 13.75L14.6666 8.25M11 2.75L18.3333 6.41667V11.9167C18.3333 15.5833 11 19.25 11 19.25C11 19.25 3.66663 15.5833 3.66663 11.9167V6.41667L11 2.75Z" stroke="#5D6B7E" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      }
      @case ('lock') {
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <rect x="3.5" y="7.5" width="11" height="8" rx="2" stroke="currentColor" stroke-width="1.7" />
          <path d="M5.5 7.5V5a3.5 3.5 0 0 1 7 0v2.5M9 10.7v1.8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
        </svg>
      }
      @case ('search') {
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <path d="M15.75 15.75L12 12M13.5 7.5C13.5 9.0913 12.8679 10.6174 11.7426 11.7426C10.6174 12.8679 9.0913 13.5 7.5 13.5C5.9087 13.5 4.38258 12.8679 3.25736 11.7426C2.13214 10.6174 1.5 9.0913 1.5 7.5C1.5 5.9087 2.13214 4.38258 3.25736 3.25736C4.38258 2.13214 5.9087 1.5 7.5 1.5C9.0913 1.5 10.6174 2.13214 11.7426 3.25736C12.8679 4.38258 13.5 5.9087 13.5 7.5Z" stroke="#5D6B7E" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      }
      @case ('edit') {
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <path d="M11.25 3.74998L14.25 6.74998M3 15L6 14.25L15 5.24998C15.3978 4.85216 15.6213 4.31259 15.6213 3.74998C15.6213 3.18737 15.3978 2.64781 15 2.24998C14.6022 1.85216 14.0626 1.62866 13.5 1.62866C12.9374 1.62866 12.3978 1.85216 12 2.24998L3 11.25V15Z" stroke="#5D6B7E" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      }
      @case ('trash') {
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <path d="M2.25 4.5H15.75M6.75 4.5V2.25H11.25V4.5M3.75 4.5L4.5 15.75H13.5L14.25 4.5M7.5 7.5V12.75M10.5 7.5V12.75" stroke="#7A3434" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      }
    }
  `
})
export class UsuariosIconsComponent {
  readonly name = input.required<'info' | 'user' | 'edit-large' | 'shield' | 'lock' | 'search' | 'edit' | 'trash'>();
}
