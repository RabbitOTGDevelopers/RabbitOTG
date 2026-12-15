/// Data classes for what the server sends (lib/app/api.js). fromJson reads the server's snake_case fields.
///
/// The signed-in account (users table). phone is '' until given.
class UserInfo {
  final String id, phone, name, email;
  const UserInfo({required this.id, required this.phone, required this.name, required this.email});
  factory UserInfo.fromJson(Map<String, dynamic> j) =>
      UserInfo(id: j['id'] ?? '', phone: j['phone'] ?? '', name: j['name'] ?? '', email: j['email'] ?? '');
}

/// Average stars received and how many ratings; avg is null without ratings.
class Rating {
  final int count;
  final double? avg;
  const Rating(this.count, this.avg);
  factory Rating.fromJson(Map<String, dynamic>? j) =>
      j == null ? const Rating(0, null) : Rating(j['count'] ?? 0, (j['avg'] as num?)?.toDouble());
}

/// Where RabbitOTG sends a worker's earnings: bank, account holder and the last 4 digits (the number is never sent back).
class BankInfo {
  final String bank, holder, last4;
  const BankInfo(this.bank, this.holder, this.last4);
  factory BankInfo.fromJson(Map<String, dynamic> j) => BankInfo(j['bank'] ?? '', j['holder'] ?? '', j['last4'] ?? '');
}

/// The account's worker record: from the website registration or from applying in the Partner app ([fromApp]).
/// status: new, contacted, verified, rejected. [skills] and [areas] decide which jobs the worker sees.
class WorkerInfo {
  final String ref, status, name;
  final bool fromApp, anywhere;
  final List<String> skills, areas;
  final BankInfo? bank;
  const WorkerInfo(
    this.ref,
    this.status,
    this.name, {
    this.fromApp = false,
    this.anywhere = false,
    this.skills = const [],
    this.areas = const [],
    this.bank,
  });
}

/// GET /me: the account, its rating, and its worker registration (null when not registered).
class Me {
  final UserInfo user;
  final Rating rating;
  final WorkerInfo? worker;

  /// Id of the profile picture, if one was uploaded (see PhotoView).
  final String? photoId;
  const Me(this.user, this.rating, this.worker, {this.photoId});
  factory Me.fromJson(Map<String, dynamic> j) {
    final w = j['worker'] as Map<String, dynamic>?;
    return Me(
      UserInfo.fromJson(j['user']),
      Rating.fromJson(j['rating']),
      w == null
          ? null
          : WorkerInfo(
              w['ref'],
              w['status'],
              w['name'] ?? '',
              fromApp: w['from_app'] == true,
              anywhere: w['anywhere'] == true,
              skills: List<String>.from(w['skills'] ?? const []),
              areas: List<String>.from(w['areas'] ?? const []),
              bank: w['bank'] == null ? null : BankInfo.fromJson(w['bank']),
            ),
      photoId: j['photo_id'] as String?,
    );
  }
}

/// Settings the apps read before sign-in (GET /config).
class AppConfig {
  final bool workerForm;
  final int cashFeePct, maxHelpers;
  const AppConfig({this.workerForm = false, this.cashFeePct = 0, this.maxHelpers = 5});
  factory AppConfig.fromJson(Map<String, dynamic> j) => AppConfig(
    workerForm: j['worker_form'] == true,
    cashFeePct: (j['cash_fee_pct'] as num?)?.toInt() ?? 0,
    maxHelpers: (j['max_helpers'] as num?)?.toInt() ?? 5,
  );
}

/// One "Popular" job idea on the customer home screen (GET /templates). Tapping it opens the post form pre-filled.
class JobIdea {
  final String key, category, title, details;
  final int hours, priceHkd;
  const JobIdea(this.key, this.category, this.title, this.details, this.hours, this.priceHkd);
  factory JobIdea.fromJson(Map<String, dynamic> j) => JobIdea(
    j['key'] ?? '',
    j['category'] ?? 'other',
    j['title'] ?? '',
    j['details'] ?? '',
    (j['hours'] as num?)?.toInt() ?? 2,
    (j['price_hkd'] as num?)?.toInt() ?? 200,
  );
}

/// A task as this viewer may see it (address only for its customer and its worker). Money is in HK cents.
class Task {
  final String id, category, title, description, district, startsAt, status, payStatus, role;
  final String? address, workerName, customerName;
  final int hours, priceCents, earningCents;

  /// When the job time is over (start + hours), and, while waiting for the customer's confirmation, when the server
  /// confirms it by itself (null when it will not, e.g. a problem was reported).
  final DateTime? endAt, autoConfirmAt;

  /// A problem was reported and the owner has not decided yet: the money stays held. [issueMine]: this user reported
  /// it; [issueOther]: the other side did (both can be true).
  final bool issue, issueMine, issueOther;

  /// Worker: the last moment they may cancel this accepted job (10 h before the start).
  final DateTime? cancelUntil;

  /// Customer: the task is looking for a helper again because the one who had accepted it cancelled.
  final bool helperCancelled;
  final Rating? workerRating;
  final int? myRating;

  /// 'digital' (card, held then taken) or 'cash' (the customer pays the worker in cash). Chosen at posting, never changes.
  final String payMode;

  /// Jobs posted for several helpers are one task per helper: they share [groupId]; [helperNo] of [helpersTotal].
  final String? groupId, repostOf, workerPhotoId, customerPhotoId;
  final int helperNo, helpersTotal;
  final List<String> photos;
  const Task({
    required this.id,
    required this.category,
    required this.title,
    required this.description,
    required this.district,
    required this.startsAt,
    required this.status,
    required this.payStatus,
    required this.role,
    required this.hours,
    required this.priceCents,
    required this.earningCents,
    this.address,
    this.workerName,
    this.customerName,
    this.workerRating,
    this.myRating,
    this.endAt,
    this.autoConfirmAt,
    this.issue = false,
    this.issueMine = false,
    this.issueOther = false,
    this.cancelUntil,
    this.helperCancelled = false,
    this.payMode = 'digital',
    this.groupId,
    this.repostOf,
    this.workerPhotoId,
    this.customerPhotoId,
    this.helperNo = 1,
    this.helpersTotal = 1,
    this.photos = const [],
  });

  factory Task.fromJson(Map<String, dynamic> j) => Task(
    id: j['id'],
    category: j['category'],
    title: j['title'],
    description: j['description'] ?? '',
    district: j['district'],
    startsAt: j['starts_at'],
    status: j['status'],
    payStatus: j['pay_status'],
    role: j['role'] ?? 'viewer',
    hours: j['hours'],
    priceCents: j['price_cents'],
    earningCents: j['earning_cents'] ?? 0,
    address: j['address'],
    workerName: j['worker']?['name'],
    workerRating: j['worker'] == null ? null : Rating.fromJson(j['worker']['rating']),
    customerName: j['customer']?['name'],
    myRating: j['my_rating'],
    endAt: j['end_at'] == null ? null : DateTime.parse(j['end_at']).toLocal(),
    autoConfirmAt: j['auto_confirm_at'] == null ? null : DateTime.parse(j['auto_confirm_at']).toLocal(),
    issue: j['issue'] == true,
    issueMine: j['issue_by_me'] == true,
    issueOther: j['issue_by_other'] == true,
    cancelUntil: j['cancel_until'] == null ? null : DateTime.parse(j['cancel_until']).toLocal(),
    helperCancelled: j['helper_cancelled'] == true,
    payMode: j['pay_mode'] ?? 'digital',
    groupId: j['group_id'] as String?,
    repostOf: j['repost_of'] as String?,
    workerPhotoId: j['worker']?['photo_id'] as String?,
    customerPhotoId: j['customer']?['photo_id'] as String?,
    helperNo: (j['helper_no'] as num?)?.toInt() ?? 1,
    helpersTotal: (j['helpers_total'] as num?)?.toInt() ?? 1,
    photos: List<String>.from(j['photos'] ?? const []),
  );

  bool get isCash => payMode == 'cash';

  DateTime get start => DateTime.parse(startsAt).toLocal();
  bool get isActive =>
      const ['awaiting_payment', 'open', 'accepted', 'in_progress', 'awaiting_confirm'].contains(status);
}

/// One chat message on a task; mine is true for the viewer's own messages.
class ChatMessage {
  final int id;
  final bool mine;
  final String body;
  final DateTime at;
  const ChatMessage(this.id, this.mine, this.body, this.at);
  factory ChatMessage.fromJson(Map<String, dynamic> j) =>
      ChatMessage(j['id'], j['mine'] == true, j['body'], DateTime.parse(j['at']).toLocal());
}

/// Partner app Earnings tab: owed and paid out (HK cents), jobs done, rating.
class Earnings {
  final int owedCents, paidCents, jobs;
  final Rating rating;
  const Earnings(this.owedCents, this.paidCents, this.jobs, this.rating);
}

/// What the AI assistant has understood so far. Every field is checked by the server; null means not known (yet).
class TaskDraft {
  final String? category, title, description, district;
  final DateTime? startsAt;
  final int? hours, priceHkd;
  final int helpers;
  const TaskDraft({
    this.category,
    this.title,
    this.description,
    this.district,
    this.startsAt,
    this.hours,
    this.priceHkd,
    this.helpers = 1,
  });
  factory TaskDraft.fromJson(Map<String, dynamic> j) => TaskDraft(
    category: j['category'],
    title: j['title'],
    description: j['description'],
    district: j['district'],
    startsAt: j['starts_at'] == null ? null : DateTime.parse(j['starts_at']).toLocal(),
    hours: j['hours'],
    priceHkd: j['price_hkd'],
    helpers: j['helpers'] ?? 1,
  );
  bool get isEmpty =>
      category == null && title == null && district == null && startsAt == null && hours == null && priceHkd == null;
}

/// One answer from the AI assistant: its message, the draft, and what is still missing.
class AssistantTurn {
  final String reply;
  final bool refused, ready;
  final TaskDraft draft;
  final List<String> missing, problems;
  const AssistantTurn(this.reply, this.refused, this.ready, this.draft, this.missing, this.problems);
  factory AssistantTurn.fromJson(Map<String, dynamic> j) => AssistantTurn(
    j['reply'] ?? '',
    j['refused'] == true,
    j['ready'] == true,
    TaskDraft.fromJson(j['draft'] ?? {}),
    List<String>.from(j['missing'] ?? const []),
    List<String>.from(j['problems'] ?? const []),
  );
}
