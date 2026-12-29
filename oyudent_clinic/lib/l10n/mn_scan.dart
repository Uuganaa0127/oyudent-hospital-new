const mnScan = <String, String>{
  'Dental chair': 'Эмчилгээний сандал',
  'Staff sign in': 'Ажилтан нэвтрэх',
  'Use your clinic staff account.':
      'Эмнэлгийн ажилтны бүртгэлээрээ нэвтэрнэ үү.',
  'Sign in to the shared clinic. Open a visit to show scans and photos or start the camera.':
      'Эмнэлгийн нэгдсэн системд нэвтэрнэ үү. Үзлэгийг нээгээд скан, гэрэл зураг харуулах эсвэл камераа асаах боломжтой.',
  'Cannot reach the clinic server. Check the chair connection.':
      'Эмнэлгийн сервертэй холбогдсонгүй. Сүлжээний холболтоо шалгана уу.',
  'Photos': 'Гэрэл зураг',
  'Camera': 'Камер',
  'Camera view': 'Камерын харагдац',
  'Camera only': 'Зөвхөн камер',
  'Camera with CBCT': 'Камер болон CBCT',
  'No photos attached': 'Гэрэл зураг хавсаргаагүй байна',
  'No CBCT attached': 'CBCT хавсаргаагүй байна',
  'Attach files to this chart in Patient records.':
      'Үйлчлүүлэгчийн бүртгэлээс энэ картанд файл хавсаргана уу.',
  'Choose a case': 'Тохиолдол сонгох',
  'Could not open the patient files. Reopen the chart and try again.':
      'Үйлчлүүлэгчийн файлуудыг нээж чадсангүй. Картыг дахин нээж оролдоно уу.',
  'Scan folders': 'Зургийн хавтас',
  'Scanner settings': 'Сканнерын тохиргоо',
  'Choose two separate folders on this device. Access is read-only. Forgetting a folder leaves its files in place.':
      'Энэ төхөөрөмж дээр хоёр тусдаа хавтас сонгоно уу. Зөвхөн унших эрхтэй. Холболтыг салгахад файлууд устахгүй.',
  'CBCT folder': 'CBCT зургийн хавтас',
  'Oral scan folder': 'Амны сканы хавтас',
  'No folder selected': 'Хавтас сонгоогүй',
  'Choose folder': 'Хавтас сонгох',
  'Change folder': 'Хавтас солих',
  'Forget folder': 'Холболт салгах',
  'Refresh folder': 'Хавтас шинэчлэх',
  'Browse scans': 'Зураг сонгох',
  'Remove selection': 'Сонголт цуцлах',
  'Choose a different scan for each arch.':
      'Дээд, доод эрүү тус бүрд өөр файл сонгоно уу.',
  'Check that all scans belong to the same patient. Previewing a scan does not attach it to a record.':
      'Бүх зураг нэг үйлчлүүлэгчийнх эсэхийг шалгана уу. Урьдчилж харахад картанд файл хавсаргахгүй.',
  'Use the oral scan folder in patient records or lab orders. Open the web app for 3D mesh preview.':
      'Амны сканы хавтсыг үйлчлүүлэгчийн карт болон лабораторийн захиалгад ашиглана. 3D загварыг веб хувилбараар үзнэ үү.',
  'Open CBCT': 'CBCT нээх',
  'Open in Jaw Studio': 'Jaw Studio-д нээх',
  'Search files or folders': 'Файл, хавтас хайх',
  'No matching scans': 'Тохирох зураг олдсонгүй',
  'DICOM in this folder': 'Энэ хавтас дахь DICOM',
  'DICOM files are grouped by folder. Select one folder containing only one series, or one ZIP.':
      'DICOM файлуудыг хавтсаар бүлэглэв. Зөвхөн нэг цуврал агуулсан хавтас эсвэл нэг ZIP файл сонгоно уу.',
  'Use scan': 'Сонгох',
  'From scan folders': 'Зургийн хавтаснаас',
  'From oral scan folder': 'Амны сканы хавтаснаас',
  'Choose separate folders that do not overlap.':
      'Нэг нь нөгөөдөө агуулагдаагүй хоёр тусдаа хавтас сонгоно уу.',
  'Choose a smaller folder or a single study.':
      'Цөөн файлтай хавтас эсвэл нэг шинжилгээ сонгоно уу.',
  'Choose the scan folder again.': 'Зургийн хавтсыг дахин сонгоно уу.',
  'This scan changed. Refresh the folder and try again.':
      'Зураг өөрчлөгдсөн байна. Хавтсыг шинэчлээд дахин оролдоно уу.',
  'Choose up to 256 MiB and 32,768 files.':
      'Нийт 256 МиБ, 32,768 хүртэл файл сонгоно уу.',
  'Folder access is unavailable here. Use the file picker or open the app in Chrome or Edge on a computer.':
      'Энд хавтаст хандах боломжгүй. Файлаа шууд сонгох эсвэл компьютерын Chrome, Edge хөтчөөр нээнэ үү.',
  "CBCT viewer": "CBCT зураг",
  "Quick viewer": "Шуурхай харах",
  "Jaw Studio could not start on this Mac.":
      "Энэ Mac дээр Jaw Studio-г нээж чадсангүй.",
  "Use Quick viewer for a local scan or try again.":
      "Шуурхай харах горимоор нээнэ үү эсвэл дахин оролдоно уу.",
  "Select DICOM files or ZIP.": "DICOM файл эсвэл ZIP архив сонгоно уу.",
  "Open scan": "Зураг нээх",
  "Could not open the scan. Check file access and try again.":
      "Зургийг нээж чадсангүй. Файлын зөвшөөрлийг шалгаад дахин оролдоно уу.",
  "Rendering failed. Try a smaller study.":
      "Зураг дүрсэлж чадсангүй. Бага хэмжээтэй зураг сонгоно уу.",
  "Reviewed threshold saved on this device.":
      "Шалгасан босго утгыг энэ төхөөрөмжид хадгаллаа.",
  "Clear local thresholds?": "Хадгалсан босго утгуудыг устгах уу?",
  "Delete all saved CBCT learning examples for this app on this device. Clinic records will stay unchanged.":
      "Энэ төхөөрөмжид хадгалсан CBCT сургалтын бүх жишээг устгана. Эмнэлгийн бүртгэл хэвээр үлдэнэ.",
  "Clear examples": "Жишээнүүдийг устгах",
  "Local threshold examples cleared.": "Босго утгын жишээнүүдийг устгалаа.",
  "Local learning is unavailable. Viewing still works.":
      "Энэ төхөөрөмж дээр суралцах боломжгүй. Зургийг үзэх боломжтой.",
  "Synthetic demo": "Загвар зураг",
  "Local DICOM study": "DICOM зураг",
  "Threshold": "Босго утга",
  "Zoom": "Томруулалт",
  "Slice": "Зүслэг",
  "Contrast": "Ялгарал",
  "Release to rebuild the surface": "Гадаргууг шинэчлэхийн тулд тавина уу",
  "Slices follow acquisition axes. Check orientation against the original study.":
      "Зүслэгийг зураг авсан тэнхлэгээр харуулна. Чиглэлийг эх зурагтай тулган шалгана уу.",
  "Reset view": "Анхны харагдац",
  "Local ML suggestions": "Төхөөрөмжийн ML санал",
  "Off by default. The CPU viewer works independently.":
      "Анхдагчаар унтраалттай. CPU дүрслэл бие даан ажиллана.",
  "Demo studies stay out of learning.": "Загвар зургийг сургалтад ашиглахгүй.",
  "Previous settings favored defaults.":
      "Анхны тохиргоо илүү тохиромжтой байв.",
  "No similar examples yet.": "Төстэй жишээ алга.",
  "Saved threshold for this study": "Энэ зургийн хадгалсан босго утга",
  "Save only after review. This stores numeric features, a study fingerprint and thresholds locally.":
      "Шалгасны дараа хадгална уу. Тоон шинжүүд, зургийн таних код, босго утгыг энэ төхөөрөмжид хадгална.",
  "Learn reviewed threshold": "Шалгасан утгаар сургах",
  "Clear local examples": "Хадгалсан жишээг устгах",
  "For research and demonstration. Verify the scan against the chart. No scan is attached to the patient record.":
      "Судалгаа, танилцуулгад зориулав. Зургийг карттай тулган шалгана уу. Энэ горимд зураг картанд автоматаар хавсаргахгүй.",
  "No visible surface. Lower the threshold.":
      "Гадаргуу харагдахгүй байна. Босго утгыг багасгана уу.",
  "SYNTHETIC DEMO": "ЗАГВАР ЗУРАГ",
  "LOCAL STUDY · CHECK PATIENT": "ЗУРАГ · ҮЙЛЧЛҮҮЛЭГЧИЙГ ШАЛГАНА УУ",
  "Drag to rotate   ·   Scroll to zoom":
      "Чирж эргүүлнэ   ·   Гүйлгэж томруулна",
  "Scroll to change slice": "Зүслэг өөрчлөхийн тулд гүйлгэнэ үү",
  "Open DICOM or ZIP": "DICOM эсвэл ZIP нээх",
  "Try synthetic scan": "Загвар зураг үзэх",
  "Opening local study…": "Зураг нээж байна…",
  "Open a CBCT study": "CBCT зураг нээх",
  "Choose one complete series of uncompressed DICOM files or a ZIP containing them. Verify the chart before selecting a study.":
      "Шахалтгүй DICOM файлын бүтэн цуврал эсвэл тэдгээрийг агуулсан ZIP архив сонгоно уу. Эхлээд картыг шалгана уу.",
  "Rust CPU renderer  ·  Machine learning off":
      "Rust CPU дүрслэл  ·  Машин сургалт унтраалттай",
  "Research prototype. Files stay on this device and are not attached to a patient record.":
      "Судалгааны загвар. Файлууд энэ төхөөрөмж дээр үлдэнэ. Картад автоматаар хавсаргахгүй.",
  "Axial": "Хөндлөн",
  "Coronal": "Нүүрэн",
  "Sagittal": "Сумын",
  "Axial · oblique": "Хөндлөн · ташуу",
  "Coronal · oblique": "Нүүрэн · ташуу",
  "Sagittal · oblique": "Сумын · ташуу",
  "The scan engine stopped. Reopen the viewer.":
      "Зураг боловсруулах систем зогслоо. Дахин нээнэ үү.",
  "This scan session is closed.": "Зургийн цонх хаагдсан байна.",
  "Unable to read the selected files. Check file access.":
      "Сонгосон файлыг уншиж чадсангүй. Зөвшөөрлийг шалгана уу.",
  "Unable to process this scan. Check the file format and engine installation.":
      "Зургийг боловсруулж чадсангүй. Файлын формат, програмын суулгацыг шалгана уу.",
};
