import { Routes } from '@angular/router';
import { authGuard, guestGuard, selectedProfileGuard, captureMenuGuard, edicionExpedienteGuard, salirEdicionExpedienteGuard } from './features/auth/presentation/guards/auth.guard';

export const routes: Routes = [
  { path: '', redirectTo: 'login', pathMatch: 'full' },
  {
    path: 'login',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/presentation/pages/login-page/login-page.component').then(m => m.LoginPageComponent)
  },
  {
    path: 'validacion-inicial',
    canActivate: [authGuard],
    loadComponent: () => import('./features/flow/initial-validation-page.component').then(m => m.InitialValidationPageComponent)
  },
  {
    path: 'panel-registro',
    canActivate: [authGuard],
    loadComponent: () => import('./features/flow/registro-panel.component').then(m => m.RegistroPanelComponent)
  },
  { path: 'consulta/expediente/editar', canActivate: [authGuard, edicionExpedienteGuard], canDeactivate: [salirEdicionExpedienteGuard], data: { consulta: true, edicion: true },
    loadComponent: () => import('./features/menu/presentation/pages/menu-page/menu-page.component').then(m => m.MenuPageComponent) },
  { path: 'consulta/expediente/editar/registro', canActivate: [authGuard, edicionExpedienteGuard], canDeactivate: [salirEdicionExpedienteGuard], data: { consulta: true, edicion: true },
    loadComponent: () => import('./features/registro/presentation/pages/registro-page/registro-page.component').then(m => m.RegistroPageComponent) },
  { path: 'consulta/expediente/editar/modulo/:modulo', canActivate: [authGuard, edicionExpedienteGuard], canDeactivate: [salirEdicionExpedienteGuard], data: { consulta: true, edicion: true },
    loadComponent: () => import('./features/expediente/presentation/pages/modulo-page/modulo-page.component').then(m => m.ModuloPageComponent) },
  { path: 'consulta/expediente', canActivate: [authGuard], data: { consulta: true },
    loadComponent: () => import('./features/menu/presentation/pages/menu-page/menu-page.component').then(m => m.MenuPageComponent) },
  { path: 'consulta/expediente/registro', canActivate: [authGuard], data: { consulta: true },
    loadComponent: () => import('./features/registro/presentation/pages/registro-page/registro-page.component').then(m => m.RegistroPageComponent) },
  { path: 'consulta/expediente/modulo/:modulo', canActivate: [authGuard], data: { consulta: true },
    loadComponent: () => import('./features/expediente/presentation/pages/modulo-page/modulo-page.component').then(m => m.ModuloPageComponent) },
  { path: 'borradores', canActivate: [authGuard],
    loadComponent: () => import('./features/flow/borradores-page.component').then(m => m.BorradoresPageComponent) },
  {
    path: 'consulta',
    canActivate: [authGuard],
    loadComponent: () => import('./features/flow/consulta-page.component').then(m => m.ConsultaPageComponent)
  },
  {
    path: 'menu',
    canActivate: [authGuard, captureMenuGuard],
    loadComponent: () => import('./features/menu/presentation/pages/menu-page/menu-page.component').then(m => m.MenuPageComponent)
  },
  {
    path: 'registro',
    canActivate: [authGuard],
    loadComponent: () => import('./features/registro/presentation/pages/registro-page/registro-page.component').then(m => m.RegistroPageComponent)
  },
  {
    path: 'modulo/:modulo',
    canActivate: [authGuard, selectedProfileGuard],
    loadComponent: () => import('./features/expediente/presentation/pages/modulo-page/modulo-page.component').then(m => m.ModuloPageComponent)
  },
  { path: 'administracion', redirectTo: 'administracion/usuarios', pathMatch: 'full' },
  {
    path: 'administracion/usuarios',
    canActivate: [authGuard],
    loadComponent: () => import('./features/administracion/presentation/pages/usuarios-page/usuarios-page.component').then(m => m.UsuariosPageComponent)
  },
  { path: '**', redirectTo: 'login' }
];
