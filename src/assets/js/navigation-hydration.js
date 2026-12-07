import { getCachedNavigationContext } from './navigation-role.js';

const navigationContext = getCachedNavigationContext();
if (navigationContext) {
  const { role } = navigationContext;
  const admin = role === 'admin';
  document.querySelectorAll('[data-admin-link], [data-admin-nav]').forEach(link => {
    link.hidden = !admin;
  });
  document.querySelectorAll('[data-customer-link], [data-customer-nav]').forEach(link => {
    link.hidden = !role || admin;
  });
  const ordersLabel = document.querySelector('[data-orders-link] .menu-label, [data-view="orders"] .menu-label');
  if (ordersLabel && admin) ordersLabel.textContent = 'Pesanan & Rating';
}
