import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'mn_attendance.dart';
import 'mn_care.dart';
import 'mn_doctor_requests.dart';
import 'mn_front.dart';
import 'mn_patient.dart';
import 'mn_scan.dart';
import 'mn_tools.dart';

/// Language belongs to this installation, independent of any patient, branch
/// or signed-in account. Load before building the first route.
class ClinicLanguage extends ValueNotifier<Locale> {
  ClinicLanguage() : super(const Locale('en'));
  static const preference = 'oyudent.ui.language';
  static const supported = [Locale('mn'), Locale('en')];

  void setLocale(Locale locale) {
    if (!supported.contains(locale)) return;
    Intl.defaultLocale = locale.languageCode == 'en' ? 'en_US' : 'mn';
    value = locale;
  }

  Future<void> restore() async {
    String? stored;
    try {
      stored = await SharedPreferencesAsync().getString(preference);
    } catch (_) {
      // A browser can disable storage. The selector still works in memory.
    }
    setLocale(stored == 'en' ? const Locale('en') : const Locale('mn'));
  }

  Future<bool> choose(Locale locale) async {
    setLocale(locale);
    try {
      await SharedPreferencesAsync().setString(preference, locale.languageCode);
      return true;
    } catch (_) {
      return false;
    }
  }
}

final clinicLanguage = ClinicLanguage();
bool get isMongolian => clinicLanguage.value.languageCode == 'mn';

// Only declared interface messages enter this table. Never send display
// translations to record encoders, search IDs, or the server protocol.
final _mongolian = <String, String>{
  ...mnTools,
  ...mnAttendance,
  ...mnDoctorRequests,
  ...mnPatient,
  ...mnCare,
  ...mnScan,
  ...mnFront,
  'Care coordination': 'Тусламжийн зохицуулалт',
  'Record exchange': 'Мэдээлэл солилцоо',
  'Workforce': 'Ажилтны удирдлага',
  'This computer': 'Энэ компьютер',
  'Main server': 'Үндсэн сервер',
  'Workstation': 'Ажлын компьютер',
  'Create the first administrator or sign in to this clinic.':
      'Эхний админыг бүртгэх эсвэл эмнэлэгтээ нэвтэрнэ үү.',
  'Create the first administrator. This clinic starts without patient records.':
      'Эхний админыг бүртгэнэ үү. Үйлчлүүлэгчийн бүртгэл хоосон байна.',
  'Check for shared changes every 5 seconds on this device. Pauses while editing.':
      'Өөрчлөлтийг 5 секунд тутамд шалгана. Засварлах үед түр зогсоно.',
  'Clinic reports': 'Эмнэлгийн тайлан',
  'Shift planner': 'Ээлжийн хуваарь',
  'Apps': 'Аппууд',
};

String tr(String english) =>
    isMongolian ? (_mongolian[english] ?? english) : english;

String serviceName(String value) => switch (value) {
  'Consultation' ||
  'Cleaning' ||
  'Restoration' ||
  'Crown fitting' ||
  'Follow-up' => tr(value),
  _ => value,
};

String roomName(String value) => switch (value) {
  'Chair 1' || 'Chair 2' || 'Chair 3' => tr(value),
  _ => value,
};

String displayDate(DateTime date, [String pattern = 'd MMM yyyy']) {
  if (!isMongolian) return DateFormat(pattern, 'en_US').format(date);
  final weekday = const [
    'Даваа',
    'Мягмар',
    'Лхагва',
    'Пүрэв',
    'Баасан',
    'Бямба',
    'Ням',
  ][date.weekday - 1];
  final numeric = DateFormat('yyyy.MM.dd', 'mn').format(date);
  final time = DateFormat('HH:mm', 'mn').format(date);
  return switch (pattern) {
    'EEEE, d MMMM yyyy' =>
      '${date.year} оны ${date.month}-р сарын ${date.day}, $weekday',
    'EEE, d MMM yyyy' => '$numeric, $weekday',
    'MMMM yyyy' || 'MMMM y' => '${date.year} оны ${date.month}-р сар',
    'MMM yyyy' => DateFormat('yyyy.MM', 'mn').format(date),
    'd MMM y' || 'd MMM yyyy' => numeric,
    'd MMM y, HH:mm' || 'd MMM yyyy, HH:mm' => '$numeric, $time',
    'd MMM' => DateFormat('MM.dd', 'mn').format(date),
    'd MMM, HH:mm' => DateFormat('MM.dd, HH:mm', 'mn').format(date),
    'E' => const [
      'Дав',
      'Мяг',
      'Лха',
      'Пүр',
      'Баа',
      'Бям',
      'Ням',
    ][date.weekday - 1],
    _ => DateFormat(pattern, 'mn').format(date),
  };
}

class LanguageMenu extends StatelessWidget {
  const LanguageMenu({super.key, this.compact = false, this.onDark = false});
  final bool onDark;
  final bool compact;
  @override
  Widget build(BuildContext context) {
    final selected = Localizations.localeOf(context).languageCode;
    final colors = Theme.of(context).colorScheme;
    final current = selected == 'mn' ? 'Монгол' : 'English';
    final icon = Icon(
      Icons.language_rounded,
      color: onDark ? const Color(0xffa8cdff) : colors.primary,
      size: 20,
    );
    return PopupMenuButton<Locale>(
      tooltip: selected == 'mn' ? 'Хэл сонгох' : 'Change language',
      position: PopupMenuPosition.under,
      borderRadius: BorderRadius.circular(8),
      style: onDark
          ? const ButtonStyle(
              overlayColor: WidgetStatePropertyAll(Colors.white12),
            )
          : null,
      initialValue: Locale(selected),
      onSelected: (locale) async {
        final saved = await clinicLanguage.choose(locale);
        if (!saved && context.mounted) {
          ScaffoldMessenger.maybeOf(context)?.showSnackBar(
            SnackBar(
              content: Text(
                isMongolian
                    ? 'Хэлний сонголтыг энэ төхөөрөмжид хадгалж чадсангүй.'
                    : 'The language change applies only to this session.',
              ),
            ),
          );
        }
      },
      itemBuilder: (context) => [
        for (final locale in ClinicLanguage.supported)
          CheckedPopupMenuItem<Locale>(
            value: locale,
            checked: selected == locale.languageCode,
            child: Text(locale.languageCode == 'mn' ? 'Монгол' : 'English'),
          ),
      ],
      child: compact
          ? SizedBox.square(dimension: 40, child: Center(child: icon))
          : Padding(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  icon,
                  const SizedBox(width: 10),
                  Flexible(
                    child: Text(
                      current,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        color: onDark ? Colors.white : colors.onSurface,
                        fontWeight: FontWeight.w500,
                        fontSize: 14,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Icon(
                    Icons.keyboard_arrow_down_rounded,
                    color: onDark ? Colors.white70 : colors.onSurfaceVariant,
                    size: 17,
                  ),
                ],
              ),
            ),
    );
  }
}
