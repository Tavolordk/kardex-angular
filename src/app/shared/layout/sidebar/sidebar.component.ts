import { KardexFlowService } from '../../../core/navigation/kardex-flow.service';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, output } from '@angular/core';
import { ActivatedRoute, RouterLink, RouterLinkActive } from '@angular/router';
import { ASSETS } from '../../../core/constants/assets';

interface MenuItem {
  title: string;
  description: string;
  icon: string;
  path?: string;
}

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './sidebar.component.html',
  styleUrl: './sidebar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SidebarComponent {
  readonly flow = inject(KardexFlowService);
  readonly readOnly = inject(ActivatedRoute).snapshot.data['consulta'] === true;
  constructor() {
    const destroy = inject(DestroyRef);
    if (typeof window === 'undefined') return;
    const mobile = window.matchMedia('(max-width: 900px)');
    const onChange = () => { if (this.open() === mobile.matches) this.toggled.emit(); };
    mobile.addEventListener('change', onChange);
    destroy.onDestroy(() => mobile.removeEventListener('change', onChange));
  }
  readonly open = input(true);
  readonly toggled = output<void>();
  readonly assets = ASSETS;
  // Administración muestra la interfaz Figma; la persistencia real requiere contratos de API.
  readonly items: readonly MenuItem[] = [
    { title: 'Registro', description: 'Captura inicial', icon: ASSETS.icons.registro, path: '/panel-registro' },
    { title: 'Consulta', description: 'Búsqueda de personal', icon: ASSETS.icons.search, path: '/consulta' },
    { title: 'Expediente', description: 'Apartados del perfil seleccionado', icon: ASSETS.icons.dashboard, path: '/menu' },
    { title: 'Administración', description: 'Usuarios y permisos', icon: ASSETS.icons.administration, path: '/administracion/usuarios' }
  ];
}
