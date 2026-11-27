import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withInterceptorsFromDi, withInterceptors } from '@angular/common/http';
import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';
import { sessionInterceptor } from './app/features/auth/infrastructure/session.interceptor';
import { provideAuth } from './app/features/auth/auth.providers';

bootstrapApplication(AppComponent, {
  providers: [provideRouter(routes), provideHttpClient(withInterceptorsFromDi(), withInterceptors([sessionInterceptor])), provideAuth()]
}).catch(error => console.error(error));
