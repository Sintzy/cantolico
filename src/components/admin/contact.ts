/** Abre o cliente de email com uma mensagem da administração. */
export function openAdminEmail(email: string, name: string) {
  const subject = encodeURIComponent('Cancioneiro - Contacto da Administração');
  const body = encodeURIComponent(`Olá ${name},\n\nEsta mensagem é da administração do Cancioneiro.\n\n\n\nCumprimentos,\nEquipa Cancioneiro`);
  window.open(`mailto:${email}?subject=${subject}&body=${body}`, '_blank');
}
