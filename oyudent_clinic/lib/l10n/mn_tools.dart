// Interface strings only. Model commands and stored status codes stay unchanged.
const Map<String, String> mnTools = {
  'Schedule': 'Хуваарь',
  'Show today’s schedule': 'Өнөөдрийн хуваарийг харуул',
  'Waiting list': 'Хүлээж буй хүмүүс',
  'Who is waiting today?': 'Өнөөдөр хэн хүлээж байна вэ?',
  'Doctor minutes': 'Эмчийн ажилласан минут',
  'Treatment minutes today': 'Өнөөдрийн эмчилгээний хугацаа',
  'Examined teeth': 'Үзсэн шүд',
  'Examined teeth today': 'Өнөөдөр үзсэн шүд',
  'Find opening': 'Сул цаг хайх',
  'Find openings tomorrow': 'Маргаашийн сул цагийг хайх',
  'Clinic assistant': 'Эмнэлгийн туслах',
  'Schedules, visit records and appointment openings':
      'Үзлэгийн хуваарь, тэмдэглэл болон сул цаг',
  'Ask the clinic assistant': 'Эмнэлгийн туслахаас асуух',
  'Send request': 'Илгээх',
  'Quick actions': 'Шуурхай үйлдэл',
  'Input mode · Ollama': 'Асуулт боловсруулах горим · Ollama',
  'Input mode · Built-in': 'Асуулт боловсруулах горим · Үндсэн',
  'Interpret requests with Ollama': 'Асуултыг Ollama ашиглан ойлгох',
  'Sends your typed request to Ollama on this computer.':
      'Бичсэн асуултыг энэ компьютер дээрх Ollama руу илгээнэ.',
  'Installed model name': 'Суулгасан загварын нэр',
  'Enter a name from ollama list': 'ollama list дэх нэрийг оруулна уу',
  'Completed treatment time': 'Дууссан эмчилгээний хугацаа',
  'All doctors': 'Бүх эмч',
  'Appointment openings': 'Үзлэгийн сул цаг',
  'Search window 09:00–18:00 · 15-minute intervals':
      '09:00–18:00 цагийн хооронд 15 минутын зайтай хайна',
  'Patient': 'Үйлчлүүлэгч',
  'Doctor': 'Эмч',
  'Service': 'Үйлчилгээ',
  'Choose a patient, doctor and service to see matching times.':
      'Боломжтой цагуудыг харахын тулд үйлчлүүлэгч, эмч, үйлчилгээг сонгоно уу.',
  'No matching openings. Try another day or doctor.':
      'Тохирох сул цаг алга. Өөр өдөр эсвэл эмч сонгоно уу.',
  'Review booking': 'Захиалгаа шалгах',
  'Confirm booking': 'Цаг захиалгыг батлах',
  'Try a schedule, waiting list, treatment-time report, examined teeth or booking request.':
      'Хуваарь, хүлээж буй хүмүүс, эмчилгээний хугацаа, үзсэн шүд эсвэл сул цагийн талаар асууна уу.',
  'Could not interpret the request. Try a quick action.':
      'Асуултыг ойлгосонгүй. Шуурхай үйлдлээс сонгоно уу.',
  'Service details changed. Review the updated booking.':
      'Үйлчилгээний мэдээлэл өөрчлөгдсөн байна. Захиалгаа дахин шалгана уу.',
  'That time has passed. Choose another opening.':
      'Энэ цаг өнгөрсөн байна. Өөр сул цаг сонгоно уу.',
  'Could not save this booking. Please retry.':
      'Захиалгыг хадгалж чадсангүй. Дахин оролдоно уу.',
  'Unrecognized model response.': 'Загварын хариуг таньсангүй.',
  'Invalid model response.': 'Загварын хариу буруу байна.',
  'Unsupported year.': 'Энэ оныг сонгох боломжгүй.',
  'Use today, tomorrow, yesterday or a date such as 2026-12-14.':
      'Өнөөдөр, маргааш, өчигдөр гэж бичих эсвэл 2026-12-14 гэх мэт огноо оруулна уу.',
  'Please specify a day using YYYY-MM-DD, today, tomorrow or yesterday.':
      'Өдөр сонгохдоо он-сар-өдөр (YYYY-MM-DD), өнөөдөр, маргааш эсвэл өчигдөр гэж бичнэ үү.',
  'No patients waiting in this selection.':
      'Сонгосон нөхцөлд хүлээж буй үйлчлүүлэгч алга.',
  'No appointments in this selection.':
      'Сонгосон нөхцөлд тохирох захиалга алга.',
  'No visits for this patient in this selection.':
      'Сонгосон нөхцөлд энэ үйлчлүүлэгчийн үзлэгийн бүртгэл алга.',
  'Include the patient’s full name or chart number, for example “Examined teeth for PT-0001 today”.':
      'Үйлчлүүлэгчийн овог нэр эсвэл картын дугаарыг оруулна уу. Жишээ нь “PT-0001 өнөөдөр үзсэн шүд”.',
  'None recorded': 'Бүртгээгүй',
  'In treatment': 'Эмчилж байна',
  'Booked': 'Товлосон',
  'Checked in': 'Ирсэн',
  'Completed': 'Дууссан',
  'Cancelled': 'Цуцалсан',
  'min': 'мин',
  'Enter the name of an installed Ollama model.':
      'Суулгасан Ollama загварын нэрийг оруулна уу.',
  'Ollama is unavailable on this computer. Start Ollama or switch to Built-in.':
      'Энэ компьютерт Ollama ажиллахгүй байна. Ollama-г асаах эсвэл үндсэн горимд шилжинэ үү.',
  'The local model timed out. Retry or switch to Built-in.':
      'Энэ компьютер дээрх загвараас хариу ирсэнгүй. Дахин оролдох эсвэл үндсэн горимд шилжинэ үү.',
  'Encounter notes': 'Үзлэгийн тэмдэглэл',
  'Select a visit to draft a note from its recorded details.':
      'Тэмдэглэлийн ноорог бэлтгэх үзлэгээ сонгоно уу.',
  'Search notes, treatments and visits': 'Тэмдэглэл, эмчилгээ, үзлэг хайх',
  'No matching records.': 'Тохирох бүртгэл алга.',
  'Draft note': 'Ноорог үүсгэх',
  'Show more': 'Цааш үзэх',
  'Review encounter note': 'Үзлэгийн тэмдэглэл шалгах',
  'Recorded details': 'Бүртгэсэн мэдээлэл',
  'Editable draft': 'Засварлах ноорог',
  'Optional local rewrite': 'Энэ компьютер дээр найруулгыг засах',
  'Rewrite sends this draft to Ollama on this computer. Compare its wording with the recorded details before saving.':
      'Найруулгыг засахад нооргийг энэ компьютер дээрх Ollama руу илгээнэ. Хадгалахаасаа өмнө зассан бичвэрийг бүртгэлтэй тулгаж шалгана уу.',
  'Rewrite with Ollama': 'Ollama-аар найруулгыг засах',
  'Restore my draft': 'Эх нооргоо сэргээх',
  'I reviewed this note against the record.':
      'Тэмдэглэлийг бүртгэлтэй тулгаж шалгасан.',
  'Discard draft': 'Нооргийг устгах',
  'Save to history': 'Түүхэд хадгалах',
  'This encounter is unavailable.': 'Энэ үзлэгийн бүртгэл олдсонгүй.',
  'The encounter changed. Reopen it and review the updated details.':
      'Үзлэгийн бүртгэл өөрчлөгдсөн байна. Дахин нээж, шинэ мэдээллийг шалгана уу.',
  'The action failed. Your draft is still here.':
      'Үйлдэл амжилтгүй боллоо. Ноорог хэвээр байна.',
  'Enter an installed local Ollama model name.':
      'Энэ компьютерт суулгасан Ollama загварын нэрийг оруулна уу.',
  'Write a draft first.': 'Эхлээд нооргоо бичнэ үү.',
  'Check the installed model name and try again.':
      'Суулгасан загварын нэрийг шалгаад дахин оролдоно уу.',
  'Choose a model installed on this computer.':
      'Энэ компьютерт суулгасан загварыг сонгоно уу.',
  'Ollama did not return an edited note.':
      'Ollama засварласан тэмдэглэл буцаасангүй.',
  'Cannot reach Ollama on this computer. The draft is unchanged.':
      'Энэ компьютер дээрх Ollama-д холбогдож чадсангүй. Ноорог өөрчлөгдөөгүй.',
  'The rewrite timed out. The draft is unchanged.':
      'Засварлах хугацаа дууслаа. Ноорог өөрчлөгдөөгүй.',
  'Visit': 'Үзлэг',
  'Appointment': 'Цаг захиалга',
  'Treatment': 'Эмчилгээ',
  'Tooth': 'Шүд',
  'Encounter summary': 'Үзлэгийн хураангуй',
  'Inventory': 'Агуулах',
  'Materials by lot and expiry date': 'Материалын цуврал болон дуусах хугацаа',
  'Add lot': 'Цуврал нэмэх',
  'Find material or lot': 'Материал эсвэл цуврал хайх',
  'All': 'Бүгд',
  'Low stock': 'Нөөц бага',
  'Next 30 days': 'Дараагийн 30 хоног',
  'Expired': 'Хугацаа дууссан',
  'Expires soon': 'Хугацаа дуусах дөхсөн',
  'In stock': 'Нөөцтэй',
  'Out of stock': 'Нөөц дууссан',
  'Add your first lot. Choosing it when recording treatment deducts the units used.':
      'Эхний цувралыг нэмнэ үү. Эмчилгээг бүртгэхдээ цувралыг сонговол хэрэглэсэн хэмжээг нөөцөөс хасна.',
  'No lots match these filters.': 'Эдгээр шүүлтүүрт тохирох цуврал алга.',
  'Add material lot': 'Материалын цуврал нэмэх',
  'Save lot': 'Цувралыг хадгалах',
  'Material or product': 'Материал эсвэл бүтээгдэхүүн',
  'Lot / batch': 'Цувралын дугаар',
  'Expiry date': 'Дуусах хугацаа',
  'Unit (e.g. vial, kit)': 'Нэгж (жишээ нь шил, багц)',
  'Opening quantity': 'Эхний үлдэгдэл',
  'Reorder at or below': 'Дахин захиалах доод хэмжээ',
  'Expired lots can only be discarded.':
      'Хугацаа дууссан цувралыг зөвхөн устгах боломжтой.',
  'Choose an expiry date.': 'Дуусах хугацааг сонгоно уу.',
  'Cancel': 'Болих',
  'Saving…': 'Хадгалж байна…',
  'Receive stock': 'Орлого бүртгэх',
  'Use stock': 'Зарцуулалт бүртгэх',
  'Discard stock': 'Устгал бүртгэх',
  'Confirm': 'Батлах',
  'Quantity': 'Тоо хэмжээ',
  'Reference (optional)': 'Баримтын дугаар (заавал биш)',
  'Reason': 'Шалтгаан',
  'Balance': 'Үлдэгдэл',
  'Entry': 'Бүртгэл',
  'Close': 'Хаах',
  'Lot': 'Цуврал',
  'Expires': 'Дуусах хугацаа',
  'Receive': 'Орлого авах',
  'Use': 'Зарлага гаргах',
  'Discard': 'Устгах',
  'History': 'Түүх',
  'Opening count': 'Эхний үлдэгдэл',
  'Stock lot': 'Агуулахын цуврал',
  'Manual entry': 'Гараар оруулах',
  'Materials / products used': 'Ашигласан материал, бүтээгдэхүүн',
  'e.g. Composite A2, bonding agent': 'Жишээ нь А2 композит, бонд',
  'Lot / batch (optional)': 'Цувралын дугаар (заавал биш)',
  'Matching material and lot deduct one stock unit.':
      'Материал болон цуврал таарвал нөөцөөс нэг нэгж хасна.',
  'Units used': 'Ашигласан тоо хэмжээ',
  'Saving treatment deducts the units above.':
      'Эмчилгээг хадгалахад дээрх тоо хэмжээг нөөцөөс хасна.',
  'Enter a material, lot number and unit.':
      'Материал, цувралын дугаар, нэгжийг оруулна уу.',
  'Enter positive stock and a non-negative reorder level.':
      'Нөөцийг тэгээс их, дахин захиалах хэмжээг тэгээс багагүй тоогоор оруулна уу.',
  'This lot already exists. Use Receive on its row.':
      'Энэ цуврал бүртгэгдсэн байна. Тухайн мөрийн “Орлого авах” товчийг дарна уу.',
  'Enter a positive whole number.': 'Тэгээс их бүхэл тоо оруулна уу.',
  'Add a reason for this stock movement.':
      'Нөөцийн хөдөлгөөний шалтгааныг бичнэ үү.',
  'Unknown stock lot.': 'Цуврал олдсонгүй.',
  'This lot has expired. Select another lot.':
      'Цувралын хугацаа дууссан байна. Өөр цуврал сонгоно уу.',
  'This lot was received after the treatment date.':
      'Энэ цувралыг эмчилгээний өдрөөс хойш хүлээж авсан байна.',
  'Check the quantity.': 'Тоо хэмжээг шалгана уу.',
  'Choose the matching inventory lot for this material.':
      'Энэ материалд тохирох цувралыг агуулахаас сонгоно уу.',
  'Enter the whole units used.': 'Ашигласан хэмжээг бүхэл тоогоор оруулна уу.',
  'This treatment already has a stock movement.':
      'Энэ эмчилгээний нөөцийн хөдөлгөөн бүртгэгдсэн байна.',
  'Lab prescription': 'Лабораторийн захиалга',
  'Lab access is required.': 'Лабораторийн хэсэгт нэвтрэх эрх шаардлагатай.',
  'Reopen the order in your current clinic.':
      'Захиалгыг одоогийн эмнэлэгт дахин нээнэ үү.',
  'Access to patient files is required.':
      'Үйлчлүүлэгчийн файлд хандах эрх шаардлагатай.',
  'Select an STL up to 100 MiB.':
      '100 МиБ-аас ихгүй хэмжээтэй STL файл сонгоно уу.',
  'STL mesh': 'STL загвар',
  'Attach STL': 'STL хавсаргах',
  'Save order': 'Захиалга хадгалах',
  'Prescribing dentist': 'Захиалсан эмч',
  'Tooth (FDI)': 'Шүдний дугаар (FDI)',
  'Teeth': 'Шүд',
  'Select teeth': 'Шүд сонгох',
  'All upper': 'Дээд бүх шүд',
  'All lower': 'Доод бүх шүд',
  'Clear selection': 'Сонголт цуцлах',
  'Select one or more teeth for this order.':
      'Захиалгад хамрагдах нэг буюу хэд хэдэн шүдийг сонгоно уу.',
  'Search or enter a lab name': 'Лабораторийн нэр хайх эсвэл оруулах',
  'Search or enter a shade code': 'Өнгөний код хайх эсвэл оруулах',
  'Clear shade': 'Өнгөний сонголт цуцлах',
  'Preview colors are approximate. Confirm the code with the lab.':
      'Дэлгэцийн өнгө нь ойролцоо жишээ юм. Өнгөний кодыг лабораторитой нягтална уу.',
  'Enter the first lab name. Saved labs appear here for future orders.':
      'Лабораторийн нэрийг оруулна уу. Хадгалсны дараа дараагийн захиалгад эндээс сонгох боломжтой.',
  'Search orders, patients, labs, teeth or shades':
      'Захиалга, үйлчлүүлэгч, лаборатори, шүд, өнгөөр хайх',
  'Laboratory': 'Лаборатори',
  'Work and material': 'Хийх ажил, материал',
  'Shade (optional)': 'Өнгө (заавал биш)',
  'Instructions (optional)': 'Заавар (заавал биш)',
  'Due date': 'Хүлээлгэн өгөх өдөр',
  'STL from this patient': 'Үйлчлүүлэгчийн STL файл',
  'Remove STL': 'STL файлыг салгах',
  'Could not open this file. Choose it again.':
      'Файлыг нээж чадсангүй. Дахин сонгоно уу.',
  'Check the scan and chart before saving. This order stays in the clinic until you export a copy.':
      'Хадгалахаас өмнө скан зураг болон картыг шалгана уу. Хуулбарыг экспортлох хүртэл захиалга эмнэлэгт хадгалагдана.',
  'Select a patient, dentist and due date.':
      'Үйлчлүүлэгч, эмч болон хүлээлгэн өгөх өдрийг сонгоно уу.',
  'Order saved in Laboratory.': 'Захиалгыг лабораторийн хэсэгт хадгаллаа.',
  'Could not finish this action. Check file access and try again.':
      'Үйлдлийг дуусгаж чадсангүй. Файлд хандах эрхийг шалгаад дахин оролдоно уу.',
  'This order changed. Review it again.':
      'Захиалга өөрчлөгдсөн байна. Дахин шалгана уу.',
  'This updates the clinic record only.':
      'Зөвхөн эмнэлгийн бүртгэл шинэчлэгдэнэ.',
  'Go back': 'Буцах',
  'Confirm status': 'Төлөв батлах',
  'Overdue': 'Хугацаа хэтэрсэн',
  'Shade': 'Өнгө',
  'Order history': 'Захиалгын түүх',
  'Export ZIP': 'ZIP файл татах',
  'Segment teeth': 'Шүд тус бүрийг ялгах',
  'Marked teeth': 'Тэмдэглэсэн шүд',
  'Mark': 'Будах',
  'Erase': 'Арилгах',
  'Rotate': 'Эргүүлэх',
  'Pan': 'Зөөх',
  'Brush size': 'Багсны хэмжээ',
  'Clear tooth': 'Тэмдэглэгээ арилгах',
  'Undo': 'Буцаах',
  'Redo': 'Сэргээх',
  'Export marked ZIP': 'Тэмдэглэгээтэй ZIP татах',
  'Close tooth segmentation?': 'Шүд ялгах цонхыг хаах уу?',
  'Markings are included only in the exported ZIP. Closing clears this session.':
      'Тэмдэглэгээ зөвхөн татсан ZIP файлд хадгалагдана. Цонхыг хаахад одоогийн тэмдэглэгээ арилна.',
  'Select a tooth and mark its visible surface. Rotate to reach the other side. Marking a face again replaces its previous tooth number.':
      'Шүдээ сонгоод харагдаж буй гадаргууг будна уу. Нөгөө талыг будахын тулд загварыг эргүүлнэ үү. Давхар будахад шүдний өмнөх дугаар солигдоно.',
  'The ZIP includes the original scan and one open surface per marked tooth. For review only. Markings are cleared on exit.':
      'ZIP файлд эх скан болон тэмдэглэсэн шүд бүрийн задгай гадаргуу багтана. Зөвхөн хянахад зориулсан. Гарахад тэмдэглэгээ арилна.',
  'Cannot display this scan.': 'Энэ сканыг харуулж чадсангүй.',
  'Select a valid STL with finite vertices and at least one usable triangle.':
      'Зөв координаттай, ядаж нэг бүрэн гурвалжинтай STL файл сонгоно уу.',
  'Select a scan with no more than 2,000,000 triangles.':
      '2,000,000 хүртэл гурвалжинтай скан сонгоно уу.',
  'Check the tooth markings against the scan and prescription.':
      'Шүдний тэмдэглэгээг скан болон захиалгатай тулгаж шалгана уу.',
  'Mark at least one prescribed tooth on the scan.':
      'Захиалгад багтсан ядаж нэг шүдийг скан дээр тэмдэглэнэ үү.',
  'Remove markings from zero-area triangles.':
      'Талбайгүй гурвалжны тэмдэглэгээг арилгана уу.',
  'Cancel order': 'Захиалга цуцлах',
  'Active': 'Идэвхтэй',
  'Prescribed': 'Захиалсан',
  'In production': 'Хийж байна',
  'Received': 'Хүлээн авсан',
  'Fitted': 'Суулгасан',
  'Closed': 'Хаасан',
  'New prescription': 'Шинэ захиалга',
  'Export ZIP saves a local copy of the prescription and any attached STL. Nothing is sent to a lab.':
      'ZIP файлд захиалга болон хавсаргасан STL файлыг хадгална. Лаборатори руу автоматаар илгээхгүй.',
  'Register a patient to start a prescription.':
      'Захиалга үүсгэхийн тулд үйлчлүүлэгч бүртгэнэ үү.',
  'No prescriptions yet. Create an order here or from a tooth chart.':
      'Захиалга алга. Эндээс эсвэл шүдний картаас захиалга үүсгэнэ үү.',
  'No orders match this filter.': 'Шүүлтүүрт тохирох захиалга алга.',
  'Choose a patient, prescribing dentist and permanent tooth.':
      'Үйлчлүүлэгч, захиалах эмч, байнгын шүдийг сонгоно уу.',
  'Enter the lab and the work requested.':
      'Лабораторийн нэр болон захиалах ажлыг оруулна уу.',
  'Choose a due date from today onward.':
      'Хүлээлгэн өгөх өдрийг өнөөдрөөс хойш эсвэл өнөөдрөөр сонгоно уу.',
  'Unknown lab order.': 'Лабораторийн захиалга олдсонгүй.',
  'Review the current status of this order.':
      'Захиалгын одоогийн төлөвийг шалгана уу.',
  'Select a complete binary or ASCII STL file.':
      'Бүрэн бүтэн хоёртын эсвэл ASCII STL файл сонгоно уу.',
  'The attached scan is missing or has changed. Check the order.':
      'Хавсаргасан скан зураг байхгүй эсвэл өөрчлөгдсөн байна. Захиалгыг шалгана уу.',
};
