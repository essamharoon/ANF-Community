// Reviewed UI terms shared across services. Keys use source copy after brand
// separation. Keep all provider names, records and actual quantities outside.
const terms={
  ar:{
    'Search for events by name':'البحث عن الفعاليات بالاسم',
    'Event name':'اسم الفعالية',
    'Event or team name':'اسم الفعالية أو الفريق',
    'Choose an event by its full name or open its page.':'اختر الفعالية باسمها الكامل أو افتح صفحتها.',
    'Event details':'تفاصيل الفعالية',
    'Compare ticket prices':'مقارنة أسعار التذاكر',
    'Ticket options by event name':'خيارات التذاكر',
    'Use the ticket picker below. Availability is checked at review.':'اختر عدد التذاكر أدناه. سنتحقق من توفرها عند مراجعة الحجز.',
    'Number of tickets':'عدد التذاكر',
    'Maximum tickets per person':'الحد الأقصى للتذاكر لكل شخص',
    'Sign in to book free tickets':'سجّل الدخول لحجز تذاكر مجانية',
    'Review free reservation':'مراجعة الحجز المجاني',
    'Review reservation':'مراجعة الحجز',
    'REVIEW RESERVATION':'مراجعة الحجز',
    'Review your selection. No tickets have been issued.':'راجع اختيارك. لم تصدر أي تذاكر بعد.',
    'Confirm free reservation':'تأكيد الحجز المجاني',
    'No payment required. Confirm only if the details match.':'لا يلزم الدفع. أكّد الحجز فقط بعد التحقق من التفاصيل.',
    'Reservation confirmed':'تم تأكيد الحجز',
    'Edit selection':'تعديل الاختيار',
    'My tickets':'تذاكري',
    'View Ticket':'عرض التذكرة',
    'Booking reference':'رقم الحجز',
    'Checking availability…':'جارٍ التحقق من التوفر…',
    ' each':' لكل تذكرة',
    ' Riyadh time':' بتوقيت الرياض'
  },
  es:{
    'Use the ticket picker below. Availability is checked at review.':'Elige el número de entradas. Comprobaremos la disponibilidad al revisar la reserva.',
    'Maximum tickets per person':'Máximo de entradas por persona',
    'Sign in to book free tickets':'Inicia sesión para reservar entradas gratuitas'
  }
}
export function reviewedTerm(language,source){
  const entries=terms[language]
  return entries&&Object.hasOwn(entries,source)?entries[source]:undefined
}
