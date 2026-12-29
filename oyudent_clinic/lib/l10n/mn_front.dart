const mnFront = <String, String>{
  'Account': 'Хэрэглэгч',
  'My account': 'Миний бүртгэл',
  'My day': 'Миний өдөр',
  'Overview': 'Тойм',
  'Clinical tools': 'Эмчийн хэрэгсэл',
  'My schedule': 'Миний хуваарь',
  'My activity': 'Миний тайлан',
  'Waiting patients': 'Хүлээж буй үйлчлүүлэгчид',
  'No patients waiting.': 'Хүлээж буй үйлчлүүлэгч алга.',
  'Choose one of your checked-in visits.':
      'Өөрийн ирсэн үйлчлүүлэгчийн үзлэгийг сонгоно уу.',
  'Finish the active treatment first.':
      'Эхлээд одоогийн эмчилгээг дуусгана уу.',
  'Record treatment as the signed-in doctor.':
      'Нэвтэрсэн эмчийн нэрээр эмчилгээг бүртгэнэ үү.',
  'Approve your doctor invitation first.':
      'Эхлээд эмчийн урилгыг зөвшөөрнө үү.',
  'Link your doctor profile': 'Эмчийн бүртгэлээ холбоно уу',
  'Approve an invitation from your branch to see your schedule. If none is listed, ask your administrator to invite this username.':
      'Хуваариа харахын тулд салбарынхаа урилгыг зөвшөөрнө үү. Урилга байхгүй бол доорх хэрэглэгчийн нэрээр урилга илгээхийг админаас хүснэ үү.',
  'Management': 'Удирдлага',
  'Management dashboard': 'Удирдлагын самбар',
  'Clinical visits': 'Эмчийн үзлэг',
  'Patient charts': 'Шүдний картууд',
  'Patient files': 'Үйлчлүүлэгчийн бүртгэл',
  'Registered patients': 'Бүртгэлтэй үйлчлүүлэгч',
  'Imaging': 'Дүрс оношилгоо',
  'Linked scans': 'Холбосон скан',
  'Lab & supplies': 'Лаборатори, хангамж',
  'Lab orders': 'Лабораторийн захиалга',
  'Stock control': 'Агуулахын хяналт',
  'Open cases': 'Идэвхтэй захиалга',
  'Finance & reports': 'Санхүү, тайлан',
  'Reports': 'Тайлангууд',
  'Completed today': 'Өнөөдөр дууссан',
  'Team & scheduling': 'Баг, цагийн хуваарь',
  'Clocked in': 'Ажиллаж байгаа',
  'Scheduled today': 'Өнөөдрийн захиалга',
  'Schedules, waiting list and available times':
      'Цагийн хуваарь, хүлээлгийн жагсаалт, сул цаг',
  'Ask about the schedule, waiting list or available times.':
      'Цагийн хуваарь, хүлээлгийн жагсаалт эсвэл сул цагийн талаар асууна уу.',
  'Auto sync': 'Автомат синк',
  'Last checked': 'Сүүлд шалгасан',
  'Check for shared changes every 20 seconds on this device. Pauses while editing.':
      'Энэ төхөөрөмж дээр хамтын бүртгэлийн өөрчлөлтийг 20 секунд тутамд шалгана. Засварлах үед түр зогсоно.',
  'This sync setting applies to this session only.':
      'Синкийн тохиргоо энэ удаагийн нэвтрэлтэд үйлчилнэ.',
  'Sync unavailable. Retrying automatically.':
      'Синк хийх боломжгүй. Автоматаар дахин оролдоно.',
  'Invitations and approved doctors': 'Урилга болон зөвшөөрсөн эмч нар',
  'Sign in to invite a doctor': 'Эмч урихын тулд нэвтрэх',
  'Demo doctors stay on this device. Use the shared hospital for approval requests.':
      'Жишээ эмчийн мэдээлэл энэ төхөөрөмж дээр үлдэнэ. Эмчид хүсэлт илгээх бол хамтын системд нэвтэрнэ үү.',
  'Invite the doctor and wait for approval.':
      'Эмчийг уриад зөвшөөрөхийг нь хүлээнэ үү.',
  'Only administrators and doctors can access doctor requests.':
      'Эмчийн урилгыг зөвхөн админ болон эмч харах эрхтэй.',
  'Oyudent Clinic': 'Oyudent эмнэлэг',
  'The clinic workspace could not be opened.':
      'Эмнэлгийн ажлын талбарыг нээж чадсангүй.',
  'Retry': 'Дахин оролдох',
  'Schedule': 'Хуваарь',
  'Patients': 'Үйлчлүүлэгчид',
  'Hospital': 'Эмнэлэг',
  'Services': 'Үйлчилгээ',
  'Doctors': 'Эмч нар',
  'Assistant': 'Туслах',
  'Workspace': 'Ажлын талбар',
  'Operations': 'Үйл ажиллагаа',
  'Practice': 'Удирдлага',
  'Expand sidebar': 'Цэсийг дэлгэх',
  'Collapse sidebar': 'Цэсийг хураах',
  'Demo clinic': 'Жишээ эмнэлэг',
  'Local workspace': 'Энэ төхөөрөмж',
  'Local demo': 'Жишээ орчин',
  'Dental lab': 'Лаборатори',
  'Dashboard': 'Тайлан',
  'Open hospital workspace': 'Эмнэлгийн цэсийг нээх',
  'Return to hospital workspace': 'Эмнэлгийн цэс рүү буцах',
  'Find patient': 'Үйлчлүүлэгч хайх',
  'Search patients': 'Үйлчлүүлэгч хайх',
  'Clinic calendar': 'Цагийн хуваарь',
  'Book appointment': 'Цаг товлох',
  'Register patient': 'Үйлчлүүлэгч бүртгэх',
  'Service catalog': 'Үйлчилгээний жагсаалт',
  'Add service': 'Үйлчилгээ нэмэх',
  'Doctor directory': 'Эмч нарын жагсаалт',
  'Add doctor': 'Эмч нэмэх',
  'Patient directory': 'Үйлчлүүлэгчдийн жагсаалт',
  'Search by name, phone or chart number':
      'Нэр, утас эсвэл картын дугаараар хайх',
  'Clear search': 'Хайлтыг цэвэрлэх',
  'No matching patients.': 'Үйлчлүүлэгч олдсонгүй.',
  'Last visit': 'Сүүлчийн үзлэг',
  'No visits yet': 'Үзлэг хийгдээгүй',
  'Appointments': 'Нийт цаг',
  'Waiting': 'Хүлээж байна',
  'In treatment': 'Эмчилж байна',
  'Completed': 'Дууссан',
  'Booked': 'Товлосон',
  'Checked in': 'Ирсэн',
  'Cancelled': 'Цуцалсан',
  'Today': 'Өнөөдөр',
  'Day': 'Өдөр',
  'Week': '7 хоног',
  'Month': 'Сар',
  'Filter by dentist': 'Эмчээр шүүх',
  'All dentists': 'Бүх эмч',
  'Mon': 'Дав',
  'Tue': 'Мяг',
  'Wed': 'Лха',
  'Thu': 'Пүр',
  'Fri': 'Баа',
  'Sat': 'Бям',
  'Sun': 'Ням',
  'Previous day': 'Өмнөх өдөр',
  'Next day': 'Дараагийн өдөр',
  'Previous week': 'Өмнөх долоо хоног',
  'Next week': 'Дараагийн долоо хоног',
  'Previous month': 'Өмнөх сар',
  'Next month': 'Дараагийн сар',
  'Daily schedule': 'Өдрийн хуваарь',
  'Clear status filter': 'Төлөвийн шүүлтийг арилгах',
  'List view': 'Жагсаалтаар',
  'Chair view': 'Сандлаар',
  'No appointments for this selection.':
      'Сонгосон нөхцөлд тохирох цаг байхгүй байна.',
  'Book this day': 'Энэ өдөр цаг товлох',
  'Show all appointments': 'Бүх цагийг харуулах',
  'Time': 'Цаг',
  'Patient': 'Үйлчлүүлэгч',
  'Service': 'Үйлчилгээ',
  'Dentist': 'Шүдний эмч',
  'Status': 'Төлөв',
  'Chair unassigned': 'Сандал сонгоогүй',
  'Chair 1': 'Сандал 1',
  'Chair 2': 'Сандал 2',
  'Chair 3': 'Сандал 3',
  'Consultation': 'Зөвлөгөө',
  'Cleaning': 'Шүд цэвэрлэх',
  'Restoration': 'Шүд ломбодох',
  'Crown fitting': 'Бүрээс тааруулах',
  'Follow-up': 'Давтан үзлэг',
  'Invalid record number.': 'Бүртгэлийн дугаар буруу байна.',
  'Enter the doctor’s name.': 'Эмчийн нэрийг оруулна уу.',
  'Unknown doctor.': 'Эмч олдсонгүй.',
  'Enter a service name and category.':
      'Үйлчилгээний нэр, ангиллыг оруулна уу.',
  'Enter a valid price and duration.':
      'Үнэ болон үргэлжлэх хугацааг зөв оруулна уу.',
  'Unknown service.': 'Үйлчилгээ олдсонгүй.',
  'A service with this name already exists.':
      'Ийм нэртэй үйлчилгээ бүртгэгдсэн байна.',
  'Choose a patient, tooth and dentist.':
      'Үйлчлүүлэгч, шүд, эмчийг сонгоно уу.',
  'Start treatment for this patient and doctor first.':
      'Энэ эмч, үйлчлүүлэгчийн эмчилгээг эхлээд эхлүүлнэ үү.',
  'Select a service.': 'Үйлчилгээ сонгоно уу.',
  'Add the material name for this lot.':
      'Энэ цувралын материалын нэрийг оруулна уу.',
  'Unknown data version': 'Өгөгдлийн хувилбар танигдсангүй.',
  'Unknown patient.': 'Үйлчлүүлэгч олдсонгүй.',
  'Date of birth must be today or earlier.':
      'Төрсөн огноо өнөөдрөөс хойш байж болохгүй.',
  'Enter a patient name and a valid phone number.':
      'Үйлчлүүлэгчийн нэр, утасны дугаарыг зөв оруулна уу.',
  'Choose a patient, dentist, service and duration.':
      'Үйлчлүүлэгч, эмч, үйлчилгээ, үргэлжлэх хугацааг сонгоно уу.',
  'Choose a booking that finishes the same day.':
      'Тухайн өдөртөө дуусах цаг сонгоно уу.',
  'This dentist already has a visit at that time.':
      'Эмчийн энэ цаг захиалгатай байна.',
  'This patient already has a visit at that time.':
      'Үйлчлүүлэгч энэ цагт өөр үзлэгтэй байна.',
  'This visit cannot start treatment.':
      'Энэ үзлэгийн эмчилгээг эхлүүлэх боломжгүй.',
  'Finish the active treatment for this doctor or patient first.':
      'Энэ эмч эсвэл үйлчлүүлэгчийн одоогийн эмчилгээг эхлээд дуусгана уу.',
  'Treatment starts before check-in. Check the device clock.':
      'Эмчилгээ эхлэх цаг ирсэн цагаас өмнө байна. Төхөөрөмжийн цагийг шалгана уу.',
  'Only an open visit can record examined teeth.':
      'Зөвхөн үргэлжилж буй үзлэгт шалгасан шүдийг бүртгэнэ.',
  'This tooth has a treatment recorded for this visit.':
      'Энэ үзлэгт уг шүдний эмчилгээг бүртгэсэн байна.',
  'This status change is unavailable.': 'Төлөвийг ингэж өөрчлөх боломжгүй.',
  'The device clock is earlier than the treatment start.':
      'Төхөөрөмжийн цаг эмчилгээ эхэлсэн цагаас өмнө байна.',
  'Please wait for the current save.': 'Хадгалж дуустал түр хүлээнэ үү.',
  'Choose a file between 1 byte and 128 MB.':
      '1 байтаас 128 МБ хүртэл хэмжээтэй файл сонгоно уу.',
  'Another change is saving. Please try again.':
      'Өөр өөрчлөлтийг хадгалж байна. Дахин оролдоно уу.',
  'Branch unavailable.': 'Салбарт хандах боломжгүй.',
  'The request was declined.': 'Хүсэлтээс татгалзлаа.',
  'Request timed out. Refresh before retrying.':
      'Хүлээлгийн хугацаа дууслаа. Мэдээллээ шинэчлээд дахин оролдоно уу.',
  'Cannot reach the shared server. Start the Oyudent hospital service on this computer.':
      'Сервертэй холбогдож чадсангүй. Энэ компьютер дээр Oyudent эмнэлгийн үйлчилгээг ажиллуулна уу.',
  'Refresh this branch before saving.':
      'Хадгалахаас өмнө салбарын мэдээллийг шинэчилнэ үү.',
};
