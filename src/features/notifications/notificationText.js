import { projectName } from '../projects/utils/projectName.js';
export function notificationText(notification, t) {
  if (notification.type === 'project_permit_received') {
    return {
      title: t('permits.receivedTitle', { project: notification.title }),
      body: t('permits.receivedBody', { company: notification.body }),
    };
  }
  if(['quote_mail_received','quote_interested','quote_response','quote_no_response','quote_delivery_failed'].includes(notification.type))return {title:t(`quotes.notice.${notification.type.slice(6)}`),body:t('quotes.title')};
  if (notification.type === 'gpr_email_order_received') {
    const order = notification.gpr_work_orders;
    return {
      title: order?.title
        ? t('gpr.notificationTitleNamed', { name: order.title })
        : t('gpr.notificationTitle'),
      body: order?.order_number
        ? t('gpr.notificationBodyNumbered', { number: order.order_number })
        : t('gpr.notificationBody'),
    };
  }
  if (notification.type !== 'project_review_approved') {
    return { title: notification.title, body: notification.body };
  }

  return {
    title: notification.projects?.name
      ? t('ההגהה אושרה והפרויקט עבר לבקרה: {{name}}', { name: projectName(notification.projects) })
      : t('ההגהה אושרה והפרויקט עבר לבקרה'),
    body: notification.profiles?.full_name
      ? t('{{name}} אישר את ההגהה. הפרויקט עבר לבקרה.', { name: notification.profiles.full_name })
      : t('הפרויקט עבר לבקרה לאחר אישור ההגהה.'),
  };
}
