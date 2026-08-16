import os
import sys
from reportlab.lib.pagesizes import A4
from reportlab.lib import colors
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, HRFlowable
)
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT, TA_JUSTIFY
from reportlab.pdfgen import canvas
import fitz  # PyMuPDF

class NumberedCanvas(canvas.Canvas):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._saved_page_states = []

    def showPage(self):
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        num_pages = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self.draw_page_decorations(num_pages)
            super().showPage()
        super().save()

    def draw_page_decorations(self, page_count):
        self.saveState()
        w, h = A4

        # Top Accent Line
        self.setFillColor(colors.HexColor('#0D9488'))  # Medical Teal
        self.rect(0, h - 5, w, 5, fill=True, stroke=False)
        self.setFillColor(colors.HexColor('#10B981'))  # Emerald Accent
        self.rect(0, h - 7, w * 0.35, 2, fill=True, stroke=False)

        # Bottom Footer Bar
        self.setFillColor(colors.HexColor('#0F172A'))  # Slate Dark
        self.rect(0, 0, w, 32, fill=True, stroke=False)

        self.setFillColor(colors.HexColor('#0D9488'))
        self.rect(0, 32, w, 2, fill=True, stroke=False)

        # Footer Text
        self.setFont("Helvetica-Bold", 8.5)
        self.setFillColor(colors.white)
        self.drawString(36, 12, "MediSecretaria AI | Protocolo Estándar de Implementación y Onboarding (SOP)")

        self.setFont("Helvetica", 8)
        self.setFillColor(colors.HexColor('#94A3B8'))
        self.drawRightString(w - 36, 12, f"Página {self._pageNumber} de {page_count}")

        self.restoreState()


def create_onboarding_pdf(filename="MediSecretaria_AI_Guia_Onboarding_Cliente.pdf"):
    doc = SimpleDocTemplate(
        filename,
        pagesize=A4,
        leftMargin=36,
        rightMargin=36,
        topMargin=32,
        bottomMargin=44
    )

    styles = getSampleStyleSheet()

    # Custom Palette
    c_dark = colors.HexColor('#0F172A')
    c_teal = colors.HexColor('#0D9488')
    c_teal_light = colors.HexColor('#F0FDFA')
    c_emerald = colors.HexColor('#10B981')
    c_emerald_light = colors.HexColor('#ECFDF5')
    c_slate_dark = colors.HexColor('#1E293B')
    c_slate_muted = colors.HexColor('#64748B')
    c_card_bg = colors.HexColor('#F8FAFC')
    c_border = colors.HexColor('#E2E8F0')
    c_amber = colors.HexColor('#D97706')

    # Typography Styles
    style_title = ParagraphStyle(
        'DocTitle',
        parent=styles['Heading1'],
        fontName='Helvetica-Bold',
        fontSize=20,
        leading=24,
        textColor=colors.white,
        alignment=TA_LEFT
    )

    style_subtitle = ParagraphStyle(
        'DocSubtitle',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=9.5,
        leading=13,
        textColor=colors.HexColor('#CBD5E1'),
        alignment=TA_RIGHT
    )

    style_section_h1 = ParagraphStyle(
        'SectionH1',
        parent=styles['Heading2'],
        fontName='Helvetica-Bold',
        fontSize=13,
        leading=16,
        textColor=c_dark,
        spaceBefore=10,
        spaceAfter=4
    )

    style_step_title = ParagraphStyle(
        'StepTitle',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=11,
        leading=14,
        textColor=c_teal
    )

    style_body = ParagraphStyle(
        'BodyDark',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=9,
        leading=13,
        textColor=c_slate_dark
    )

    story = []

    # ---------------------------------------------------------
    # HEADER BANNER
    # ---------------------------------------------------------
    header_data = [
        [
            Paragraph("<b>MediSecretaria AI</b><br/><font size=9 color='#0D9488'><b>GUÍA DE IMPLEMENTACIÓN Y SERVICIO</b></font>", style_title),
            Paragraph("<b>PROTOCOLO DE ONBOARDING PROFESIONAL</b><br/><font size=8.5 color='#94A3B8'>Pasos Estándar para Entrega y Cierre de Clientes</font>", style_subtitle)
        ]
    ]

    header_table = Table(header_data, colWidths=[270, 252])
    header_table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, -1), c_dark),
        ('PADDING', (0, 0), (-1, -1), 14),
        ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 14),
        ('TOPPADDING', (0, 0), (-1, -1), 14),
    ]))

    story.append(header_table)
    story.append(Spacer(1, 10))

    # ---------------------------------------------------------
    # EXECUTIVE INTRO BOX
    # ---------------------------------------------------------
    intro_text = (
        "<b>Propósito de esta guía:</b> Garantizar un proceso de alta de cliente impecable, ágil y profesional desde el momento en que un médico aprueba la propuesta comercial. Siguiendo este protocolo en 5 fases, asegurarás una excelente experiencia de usuario y una alta tasa de renovación de la suscripción mensual."
    )
    intro_p = Paragraph(f"<font size=9.5 color='#0F172A'>{intro_text}</font>", ParagraphStyle('Intro', parent=style_body, leading=14))
    
    intro_box = Table([[intro_p]], colWidths=[522])
    intro_box.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, -1), c_teal_light),
        ('BOX', (0, 0), (-1, -1), 1, c_teal),
        ('PADDING', (0, 0), (-1, -1), 10),
        ('LEFTPADDING', (0, 0), (-1, -1), 12),
    ]))
    story.append(intro_box)
    story.append(Spacer(1, 10))

    # ---------------------------------------------------------
    # PASO 1 Y PASO 2
    # ---------------------------------------------------------
    story.append(Paragraph("<b>Fase 1: Preparación e Ingreso del Cliente</b>", style_section_h1))
    story.append(HRFlowable(width="100%", thickness=1.5, color=c_teal, spaceBefore=2, spaceAfter=8))

    p1_content = [
        Paragraph("<b>PASO 1: Formulario de Alta y Ficha del Consultorio (Día 1)</b>", style_step_title),
        Spacer(1, 4),
        Paragraph("Envía al médico una ficha de bienvenida digital para solicitar los datos indispensables:", style_body),
        Spacer(1, 2),
        Paragraph("• <b>Datos Profesionales (para recetas PDF):</b> Nombre completo, especialidad, Matrícula Nacional/Provincial y logotipo o membrete si posee.", style_body),
        Paragraph("• <b>Parámetros del Consultorio:</b> Dirección física, piso/consultorio, mapa de acceso y duración habitual por turno (20/30 min).", style_body),
        Paragraph("• <b>Atención y Obras Sociales:</b> Días/horarios de atención, lista de prepagas aceptadas y valor de consulta particular.", style_body),
        Paragraph("• <b>Línea de WhatsApp:</b> Confirmación del número telefónico asignado al bot (WhatsApp Business recomendado).", style_body),
    ]

    p2_content = [
        Paragraph("<b>PASO 2: Configuración Técnica y Vinculación QR (Día 1 a 2)</b>", ParagraphStyle('P2T', parent=style_step_title, textColor=c_emerald)),
        Spacer(1, 4),
        Paragraph("Con la información recopilada, procede con la puesta a punto de la plataforma:", style_body),
        Spacer(1, 2),
        Paragraph("• <b>Carga de Parámetros:</b> Configura el calendario médico, franjas horarias disponibles y reglas de triaje.", style_body),
        Paragraph("• <b>Personalización de Bot:</b> Carga las respuestas automáticas para preguntas frecuentes (ubicación, prepagas, preparación).", style_body),
        Paragraph("• <b>Vinculación por Código QR:</b> Coordina un llamado de 5 min con el médico para escanear el QR desde WhatsApp <i>(Dispositivos Vinculados)</i>.", style_body),
        Paragraph("• <b>Verificación de Conexión:</b> Confirma que la línea mantenga estado activo sin interrupciones.", style_body),
    ]

    step_table1 = Table([[p1_content], [p2_content]], colWidths=[522])
    step_table1.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (0, 0), c_card_bg),
        ('BOX', (0, 0), (0, 0), 1, c_border),
        ('BACKGROUND', (0, 1), (0, 1), c_emerald_light),
        ('BOX', (0, 1), (0, 1), 1, colors.HexColor('#6EE7B7')),
        ('PADDING', (0, 0), (-1, -1), 10),
    ]))
    story.append(step_table1)
    story.append(Spacer(1, 10))

    # ---------------------------------------------------------
    # PASO 3 Y PASO 4
    # ---------------------------------------------------------
    story.append(Paragraph("<b>Fase 2: Calidad, Pruebas y Capacitación</b>", style_section_h1))
    story.append(HRFlowable(width="100%", thickness=1.5, color=c_teal, spaceBefore=2, spaceAfter=8))

    p3_content = [
        Paragraph("<b>PASO 3: Control de Calidad y Pruebas Simuladas (Antes de Lanzar)</b>", style_step_title),
        Spacer(1, 4),
        Paragraph("Realiza 3 pruebas de extremo a extremo enviando mensajes desde un celular de prueba:", style_body),
        Spacer(1, 2),
        Paragraph("• <b>Prueba A (Agendamiento de Turno):</b> Pide un turno, valida la solicitud de DNI/obra social y la confirmación automática.", style_body),
        Paragraph("• <b>Prueba B (Preguntas Frecuentes):</b> Consulta dirección y prepagas para verificar la precisión de las respuestas del bot.", style_body),
        Paragraph("• <b>Prueba C (Dictado SOAP y PDF):</b> En el panel clínico, dicta una consulta de prueba, genera la nota SOAP y descarga la receta en PDF.", style_body),
    ]

    p4_content = [
        Paragraph("<b>PASO 4: Capacitación Express de 15 Minutos (Día 3 - Inicio del Piloto)</b>", ParagraphStyle('P4T', parent=style_step_title, textColor=c_amber)),
        Spacer(1, 4),
        Paragraph("Coordina una sesión breve presencial o virtual para entregar los accesos:", style_body),
        Spacer(1, 2),
        Paragraph("• <b>Al Médico:</b> Muestra el botón del micrófono para Dictado SOAP por Voz y cómo descargar/imprimir Recetas en PDF.", style_body),
        Paragraph("• <b>A la Secretaria (si aplica):</b> Enseña la vista de la Agenda Diaria y cómo reasignar o cancelar turnos manualmente.", style_body),
        Paragraph("• <b>Entrega de Kit de Accesos:</b> Envía un PDF de 1 página con sus credenciales y contacto directo de soporte.", style_body),
    ]

    step_table2 = Table([[p3_content], [p4_content]], colWidths=[522])
    step_table2.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (0, 0), c_card_bg),
        ('BOX', (0, 0), (0, 0), 1, c_border),
        ('BACKGROUND', (0, 1), (0, 1), colors.HexColor('#FEF3C7')),
        ('BOX', (0, 1), (0, 1), 1, colors.HexColor('#FCD34D')),
        ('PADDING', (0, 0), (-1, -1), 10),
    ]))
    story.append(step_table2)

    # Page Break for Page 2
    story.append(PageBreak())

    # ---------------------------------------------------------
    # PAGE 2: SEGUIMIENTO, CONVERSIÓN Y CHECKLIST DE VERIFICACIÓN
    # ---------------------------------------------------------
    story.append(Paragraph("<b>Fase 3: Acompañamiento, Cierre y Cobro Recurrente</b>", style_section_h1))
    story.append(HRFlowable(width="100%", thickness=1.5, color=c_teal, spaceBefore=2, spaceAfter=8))

    p5_content = [
        Paragraph("<b>PASO 5: Acompañamiento en Piloto (Día 7 y Día 14)</b>", style_step_title),
        Spacer(1, 4),
        Paragraph("El secreto para asegurar la venta del servicio está en demostrar el valor durante el periodo de prueba gratis de 14 días:", style_body),
        Spacer(1, 2),
        Paragraph("• <b>Check-in al Día 7 (Mid-point):</b> Contacta al médico por WhatsApp: <i>'Hola Dr. [Nombre], ¿cómo sintieron la primera semana? Ya registramos X turnos agendados automáticamente.'</i> Resuelve cualquier duda operativa.", style_body),
        Paragraph("• <b>Reporte de Impacto al Día 12:</b> Prepara un informe sintético mostrando mensajes atendidos 24/7, turnos confirmados y reducción de ausentismo.", style_body),
        Paragraph("• <b>Cierre de Suscripción al Día 14:</b> Envía la factura/enlace de pago de la suscripción ($55.000 ARS/mes). Configura el débito o transferencia periódica.", style_body),
    ]

    p5_table = Table([[p5_content]], colWidths=[522])
    p5_table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, -1), c_emerald_light),
        ('BOX', (0, 0), (-1, -1), 1, c_emerald),
        ('PADDING', (0, 0), (-1, -1), 10),
    ]))
    story.append(p5_table)
    story.append(Spacer(1, 12))

    # ---------------------------------------------------------
    # CHECKLIST DE VERIFICACIÓN RÁPIDA (SOP MATRIZ)
    # ---------------------------------------------------------
    story.append(Paragraph("<b>Matriz de Verificación Rápida de Servicio (Checklist)</b>", style_section_h1))
    story.append(HRFlowable(width="100%", thickness=1.5, color=c_teal, spaceBefore=2, spaceAfter=8))

    chk_header = ["Etapa", "Tarea Operativa", "Responsable", "Estado"]
    chk_rows = [
        ["1. Alta", "Formulario de datos profesionales y consultorio recibido", "Cliente / Comercial", "[  ] Pendiente"],
        ["2. Setup", "Carga de agenda, prepagas y respuestas automáticas", "Soporte Técnico", "[  ] Completado"],
        ["3. QR", "Vinculación exitosa de número de WhatsApp por código QR", "Cliente / Soporte", "[  ] Completado"],
        ["4. QA", "Realización de 3 pruebas simuladas de agendamiento y dictado", "Soporte Técnico", "[  ] Verificado"],
        ["5. Launch", "Capacitación express de 15 min y entrega de accesos", "Comercial", "[  ] Completado"],
        ["6. Día 7", "Revisión a mitad de piloto y ajuste de configuraciones", "Comercial", "[  ] Pendiente"],
        ["7. Día 14", "Presentación de reporte de impacto y cobro de suscripción", "Comercial", "[  ] Suscripto"]
    ]

    chk_data = []
    for r_idx, row in enumerate([chk_header] + chk_rows):
        row_formatted = []
        for c_idx, val in enumerate(row):
            if r_idx == 0:
                p = Paragraph(f"<b>{val}</b>", ParagraphStyle('CH', parent=style_body, textColor=colors.white, fontName='Helvetica-Bold', fontSize=8.5))
            else:
                font_weight = "Helvetica-Bold" if c_idx in [0, 3] else "Helvetica"
                p = Paragraph(val, ParagraphStyle('CB', parent=style_body, fontSize=8, leading=11, fontName=font_weight))
            row_formatted.append(p)
        chk_data.append(row_formatted)

    chk_table = Table(chk_data, colWidths=[65, 270, 105, 82])
    chk_table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), c_dark),
        ('GRID', (0, 0), (-1, -1), 0.5, c_border),
        ('PADDING', (0, 0), (-1, -1), 5),
        ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
        ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, c_card_bg]),
    ]))
    story.append(chk_table)
    story.append(Spacer(1, 12))

    # ---------------------------------------------------------
    # RECOMENDACIONES DE EXCELENCIA EN EL SERVICIO
    # ---------------------------------------------------------
    rec_title = Paragraph("<b>3 Reglas de Oro para Mantener Clientes Satisfechos</b>", ParagraphStyle('RT', parent=style_body, fontSize=10, fontName='Helvetica-Bold', textColor=c_dark))
    rec_text = Paragraph(
        "<b>1. Respuesta Rápida en Soporte:</b> Tratándose de una agenda médica, responde cualquier duda técnica en menos de 30 minutos.<br/>"
        "<b>2. Monitoreo Silencioso:</b> Revisa periódicamente que la línea de WhatsApp no se haya desconectado del teléfono del médico.<br/>"
        "<b>3. Muestra Datos Reales:</b> Los médicos aprecian los números concretos: cuántos turnos se atendieron y cuántas horas ahorraron.",
        style_body
    )

    rec_table = Table([[rec_title], [Spacer(1, 2)], [rec_text]], colWidths=[522])
    rec_table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, -1), c_teal_light),
        ('BOX', (0, 0), (-1, -1), 1, c_teal),
        ('PADDING', (0, 0), (-1, -1), 8),
    ]))
    story.append(rec_table)

    # Build Document
    doc.build(story, canvasmaker=NumberedCanvas)
    print(f"[OK] PDF Guía de Onboarding generado exitosamente en: {os.path.abspath(filename)}")

    # Render PDF pages as PNG images for pre-visualization
    try:
        pdf_doc = fitz.open(filename)
        img_paths = []
        for page_num in range(len(pdf_doc)):
            page = pdf_doc[page_num]
            pix = page.get_pixmap(dpi=150)
            img_filename = f"MediSecretaria_Onboarding_Pagina_{page_num + 1}.png"
            pix.save(img_filename)
            img_paths.append(os.path.abspath(img_filename))
            print(f"[IMAGE] Pagina {page_num + 1} exportada como imagen: {img_filename}")
        return filename, img_paths
    except Exception as e:
        print(f"[WARN] No se pudo generar la vista previa en imagen: {e}")
        return filename, []

if __name__ == '__main__':
    create_onboarding_pdf()
