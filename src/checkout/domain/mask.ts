/** Datos de contacto tal como salen de la API. */
export const maskEmail = (email: string) => {
  const [user = '', domain = ''] = email.split('@');
  return `${user.slice(0, 1)}***@${domain}`;
};

export const maskPhone = (phone: string) => `******${phone.slice(-4)}`;
