import os
import sys
from reportlab.lib.pagesizes import A4
from reportlab.lib import colors
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, KeepTogether, HRFlowable
)
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT, TA_JUSTIFY
from reportlab.pdfgen import canvas
from reportlab.graphics.shapes import Drawing, Rect, Circle, String, Group, Line, Polygon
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
        self.drawString(36, 12, "MediSecretaria AI Commercial Pro | Soluciones de Inteligencia Artificial para la Salud")

        self.setFont("Helvetica", 8)
        self.setFillColor(colors.HexColor('#94A3B8'))
        self.drawRightString(w - 36, 12, f"Página {self._pageNumber} de {page_count}")

        self.restoreState()


def make_bullet_icon(color_hex, symbol="v"):
    """Generates a clean vector badge icon to avoid missing font unicode characters."""
    d = Drawing(14, 14)
    c = colors.HexColor(color_hex)
    d.add(Rect(0, 0, 14, 14, rx=3, ry=3, fillColor=c, strokeColor=None))
    if symbol == "v":  # Checkmark
        d.add(Line(3, 7, 6, 4, strokeColor=colors.white, strokeWidth=1.8, strokeLineCap=1))
        d.add(Line(6, 4, 11, 10, strokeColor=colors.white, strokeWidth=1.8, strokeLineCap=1))
    elif symbol == "x":  # Cross
        d.add(Line(4, 4, 10, 10, strokeColor=colors.white, strokeWidth=1.8, strokeLineCap=1))
        d.add(Line(4, 10, 10, 4, strokeColor=colors.white, strokeWidth=1.8, strokeLineCap=1))
    elif symbol == "*":  # Bullet dot
        d.add(Circle(7, 7, 3, fillColor=colors.white, strokeColor=None))
    return d


def create_commercial_pdf(filename="MediSecretaria_AI_Propuesta_Comercial.pdf"):
    doc = SimpleDocTemplate(
        filename,
        pagesize=A4,
        leftMargin=36,
        rightMargin=36,
        topMargin=32,
        bottomMargin=44
    )

    styles = getSampleStyleSheet()

    # Custom Color Palette
    c_dark = colors.HexColor('#0F172A')
    c_teal = colors.HexColor('#0D9488')
    c_teal_light = colors.HexColor('#F0FDFA')
    c_emerald = colors.HexColor('#10B981')
    c_emerald_light = colors.HexColor('#ECFDF5')
    c_red = colors.HexColor('#DC2626')
    c_red_light = colors.HexColor('#FEF2F2')
    c_slate_dark = colors.HexColor('#1E293B')
    c_slate_muted = colors.HexColor('#64748B')
    c_card_bg = colors.HexColor('#F8FAFC')
    c_border = colors.HexColor('#E2E8F0')
    c_gold = colors.HexColor('#D97706')

    # Typography Styles
    style_title = ParagraphStyle(
        'DocTitle',
        parent=styles['Heading1'],
        fontName='Helvetica-Bold',
        fontSize=22,
        leading=26,
        textColor=colors.white,
        alignment=TA_LEFT
    )

    style_subtitle = ParagraphStyle(
        'DocSubtitle',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=10,
        leading=14,
        textColor=colors.HexColor('#CBD5E1'),
        alignment=TA_RIGHT
    )

    style_section_h1 = ParagraphStyle(
        'SectionH1',
        parent=styles['Heading2'],
        fontName='Helvetica-Bold',
        fontSize=13.5,
        leading=17,
        textColor=c_dark,
        spaceBefore=10,
        spaceAfter=4
    )

    style_body = ParagraphStyle(
        'BodyDark',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=9,
        leading=13,
        textColor=c_slate_dark
    )

    style_card_title = ParagraphStyle(
        'CardTitle',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=10.5,
        leading=14,
        textColor=c_teal
    )

    story = []

    # ---------------------------------------------------------
    # HEADER BANNER (DARK EXECUTIVE THEME)
    # ---------------------------------------------------------
    header_data = [
        [
            Paragraph("<b>MediSecretaria AI</b><br/><font size=9.5 color='#0D9488'><b>SOLUCIONES DE IA PARA LA SALUD</b></font>", style_title),
            Paragraph("<b>PROPUESTA DE VALOR Y DOSSIER COMERCIAL</b><br/><font size=8.5 color='#94A3B8'>Gestión Inteligente y Automatización para Consultorios y Clínicas</font>", style_subtitle)
        ]
    ]

    header_table = Table(header_data, colWidths=[260, 262])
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
    # HERO SUMMARY BOX
    # ---------------------------------------------------------
    hero_text = (
        "<b>Revolucione la gestión de su consultorio médico:</b> Automatice el 100% de las consultas repetitivas de "
        "WhatsApp, reduzca el ausentismo de pacientes en un 65% y agilice el llenado de historias clínicas mediante dictado por voz inteligente."
    )
    hero_p = Paragraph(f"<font size=10.5 color='#0F172A'>{hero_text}</font>", ParagraphStyle('Hero', parent=style_body, leading=15))
    
    hero_box = Table([[hero_p]], colWidths=[522])
    hero_box.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, -1), c_teal_light),
        ('BOX', (0, 0), (-1, -1), 1, c_teal),
        ('PADDING', (0, 0), (-1, -1), 10),
        ('LEFTPADDING', (0, 0), (-1, -1), 12),
    ]))
    story.append(hero_box)
    story.append(Spacer(1, 10))

    # ---------------------------------------------------------
    # SECTION 1: EL DESAFÍO VS LA SOLUCIÓN
    # ---------------------------------------------------------
    story.append(Paragraph("<b>1. El Desafío Administrativo vs La Solución MediSecretaria AI</b>", style_section_h1))
    story.append(HRFlowable(width="100%", thickness=1.5, color=c_teal, spaceBefore=2, spaceAfter=8))

    col1_content = [
        Paragraph("<b>La Realidad Tradicional en Consultorios</b>", ParagraphStyle('RedTitle', parent=style_card_title, textColor=c_red, fontSize=10)),
        Spacer(1, 4),
        Paragraph("<font color='#DC2626'><b>[X] Horas Perdidas:</b></font> El médico y la secretaria dedican horas respondiendo WhatsApp sobre turnos, ubicación y cobertura.", style_body),
        Spacer(1, 2),
        Paragraph("<font color='#DC2626'><b>[X] Alto Ausentismo:</b></font> Hasta un 30% de turnos perdidos por falta de un sistema automático de recordatorio puntual.", style_body),
        Spacer(1, 2),
        Paragraph("<font color='#DC2626'><b>[X] Consultas Fuera de Horario:</b></font> Mensajes por las noches o fines de semana que quedan sin atención inmediata.", style_body),
        Spacer(1, 2),
        Paragraph("<font color='#DC2626'><b>[X] Carga de Tipeo Manual:</b></font> Redacción manual de historias clínicas que quita tiempo de calidad con el paciente.", style_body),
    ]

    col2_content = [
        Paragraph("<b>La Solución con MediSecretaria AI</b>", ParagraphStyle('GreenTitle', parent=style_card_title, textColor=c_emerald, fontSize=10)),
        Spacer(1, 4),
        Paragraph("<font color='#10B981'><b>[V] Atención 24/7 Automática:</b></font> La Secretaria Virtual responde WhatsApp al instante, valida datos y otorga turnos.", style_body),
        Spacer(1, 2),
        Paragraph("<font color='#10B981'><b>[V] Reducción de Ausentismo (65%):</b></font> Envío programado de recordatorios por WhatsApp 24h antes del turno.", style_body),
        Spacer(1, 2),
        Paragraph("<font color='#10B981'><b>[V] Triaje Pre-Consulta:</b></font> Recopila DNI, obra social y motivo de consulta antes del ingreso del paciente.", style_body),
        Spacer(1, 2),
        Paragraph("<font color='#10B981'><b>[V] Dictado Clínico SOAP por Voz:</b></font> Transcripción inteligente a formato médico estandarizado en 1 clic.", style_body),
    ]

    table_comp = Table([
        [col1_content, col2_content]
    ], colWidths=[255, 255])

    table_comp.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (0, 0), c_red_light),
        ('BOX', (0, 0), (0, 0), 1, colors.HexColor('#FCA5A5')),
        ('BACKGROUND', (1, 0), (1, 0), c_emerald_light),
        ('BOX', (1, 0), (1, 0), 1, colors.HexColor('#6EE7B7')),
        ('PADDING', (0, 0), (-1, -1), 8),
        ('VALIGN', (0, 0), (-1, -1), 'TOP'),
    ]))
    story.append(table_comp)
    story.append(Spacer(1, 10))

    # ---------------------------------------------------------
    # SECTION 2: PILARES TECNOLÓGICOS DEL SISTEMA
    # ---------------------------------------------------------
    story.append(Paragraph("<b>2. Pilares Tecnológicos del Sistema</b>", style_section_h1))
    story.append(HRFlowable(width="100%", thickness=1.5, color=c_teal, spaceBefore=2, spaceAfter=8))

    features_data = [
        [
            Paragraph("<b>Secretaria Virtual WhatsApp 24/7</b><br/><font color='#64748B'>Responde consultas habituales, valida horarios disponibles, solicita DNI y obra social, y realiza un triaje inicial de síntomas previo a la cita.</font>", style_body),
            Paragraph("<b>Agenda Médica Inteligente</b><br/><font color='#64748B'>Visualización diaria y mensual interactiva con semáforo de prioridad de triaje (Verde: Habitual, Amarillo: Moderado, Rojo: Urgente) y gestión de estados.</font>", style_body)
        ],
        [
            Paragraph("<b>Asistente de Dictado por Voz (SOAP)</b><br/><font color='#64748B'>Hable a su micrófono durante la consulta. La IA organiza la nota en Subjetivo, Objetivo, Evaluación y Plan, sugiriendo código de diagnóstico CIE-10.</font>", style_body),
            Paragraph("<b>Emisión de Recetas y Fichas PDF</b><br/><font color='#64748B'>Generación inmediata de recetas médicas profesionales con membrete institucional, datos del profesional, prescriptores y descarga de la Historia Clínica.</font>", style_body)
        ],
        [
            Paragraph("<b>Analíticas y Facturación Estimada</b><br/><font color='#64748B'>Control estadístico de turnos, ingresos estimados, tasa de ausentismo y distribución de pacientes por prepaga/obra social (OSDE, Swiss Medical, Galeno, etc.).</font>", style_body),
            Paragraph("<b>Vinculación QR Oficial WhatsApp</b><br/><font color='#64748B'>Conexión directa mediante escaneo de código QR a su número de WhatsApp oficial existente, sin necesidad de cambiar de línea telefónica.</font>", style_body)
        ]
    ]

    features_table = Table(features_data, colWidths=[255, 255])
    features_table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, -1), c_card_bg),
        ('BOX', (0, 0), (-1, -1), 1, c_border),
        ('INNERGRID', (0, 0), (-1, -1), 0.5, c_border),
        ('PADDING', (0, 0), (-1, -1), 8),
        ('VALIGN', (0, 0), (-1, -1), 'TOP'),
    ]))
    story.append(features_table)

    # Clean Page Break for Page 2
    story.append(PageBreak())

    # ---------------------------------------------------------
    # PAGE 2: IMPACTO ECONÓMICO (ROI), PLANES Y CONTACTO
    # ---------------------------------------------------------
    story.append(Paragraph("<b>3. Impacto Operativo y Retorno de Inversión (ROI)</b>", style_section_h1))
    story.append(HRFlowable(width="100%", thickness=1.5, color=c_teal, spaceBefore=2, spaceAfter=8))

    roi_data = [
        ["Indicador Clave", "Método Tradicional", "Con MediSecretaria AI", "Impacto Directo"],
        ["Atención a Pacientes", "Horario acotado de consultorio", "24 horas / 7 días a la semana", "Cobertura 100% de consultas"],
        ["Tasa de Ausentismo", "25% a 30% de ausencias", "Menos del 10% (recordatorio 24h)", "+15 a 20 turnos atendidos/mes"],
        ["Tiempo en Historia Clínica", "8 a 12 min por paciente", "2 min (Dictado por Voz SOAP)", "Ahorro de ~14 horas/semana"],
        ["Costo Operativo Estimado", "Secretaría presencial ($500k+)", "Suscripción accesible por médico", "Ahorro significativo en gestión"]
    ]

    style_table_cell = ParagraphStyle('TCell', parent=style_body, fontSize=8.5, leading=11)

    formatted_roi_data = []
    for row_idx, row in enumerate(roi_data):
        formatted_row = []
        for col_idx, text in enumerate(row):
            if row_idx == 0:
                p = Paragraph(f"<b>{text}</b>", ParagraphStyle('TH', parent=style_table_cell, textColor=colors.white, fontName='Helvetica-Bold'))
            elif row_idx == 4:
                p = Paragraph(f"<b>{text}</b>", ParagraphStyle('TEmerald', parent=style_table_cell, textColor=c_dark, fontName='Helvetica-Bold'))
            else:
                p = Paragraph(text, style_table_cell)
            formatted_row.append(p)
        formatted_roi_data.append(formatted_row)

    roi_table = Table(formatted_roi_data, colWidths=[115, 130, 137, 140])
    roi_table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), c_dark),
        ('ALIGN', (0, 0), (-1, -1), 'LEFT'),
        ('BACKGROUND', (0, 1), (-1, 1), colors.white),
        ('BACKGROUND', (0, 2), (-1, 2), c_card_bg),
        ('BACKGROUND', (0, 3), (-1, 3), colors.white),
        ('BACKGROUND', (0, 4), (-1, 4), c_emerald_light),
        ('GRID', (0, 0), (-1, -1), 0.5, c_border),
        ('PADDING', (0, 0), (-1, -1), 6),
        ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
    ]))
    story.append(roi_table)
    story.append(Spacer(1, 10))

    # ---------------------------------------------------------
    # SECTION 4: PLANES DE INVERSIÓN
    # ---------------------------------------------------------
    story.append(Paragraph("<b>4. Planes de Inversión y Modelos de Servicio</b>", style_section_h1))
    story.append(HRFlowable(width="100%", thickness=1.5, color=c_teal, spaceBefore=2, spaceAfter=8))

    plan1_box = [
        Paragraph("<b>PLAN CONSULTORIO INDIVIDUAL</b>", ParagraphStyle('P1Title', parent=style_card_title, textColor=c_teal, fontSize=11)),
        Spacer(1, 2),
        Paragraph("<font size=12 color='#0F172A'><b>$55.000 ARS / mes</b></font> <font size=8 color='#64748B'>(por profesional)</font>", style_body),
        Spacer(1, 4),
        Paragraph("• 1 Número de WhatsApp de Consultorio.<br/>"
                  "• Licencia de Secretaria IA 24/7 sin límite de mensajes.<br/>"
                  "• Módulo de Dictado Clínico por Voz SOAP.<br/>"
                  "• Recetas e Historias Clínicas en formato PDF.<br/>"
                  "• Setup inicial, configuración e integración: $180.000 ARS.", style_body)
    ]

    plan2_box = [
        Paragraph("<b>PLAN CENTRO MÉDICO / CLÍNICA</b>", ParagraphStyle('P2Title', parent=style_card_title, textColor=c_emerald, fontSize=11)),
        Spacer(1, 2),
        Paragraph("<font size=12 color='#0F172A'><b>$42.000 ARS / mes</b></font> <font size=8 color='#64748B'>(por profesional - mín 3)</font>", style_body),
        Spacer(1, 4),
        Paragraph("• Múltiples agendas y especialidades coordinadas.<br/>"
                  "• Secretaria IA multi-médico unificada.<br/>"
                  "• Panel de Analíticas y Liquidaciones por Obra Social.<br/>"
                  "• Soporte técnico prioritario 24/7.<br/>"
                  "• Setup bonificado para instituciones de salud.", style_body)
    ]

    plans_table = Table([[plan1_box, plan2_box]], colWidths=[255, 255])
    plans_table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (0, 0), c_teal_light),
        ('BOX', (0, 0), (0, 0), 1, c_teal),
        ('BACKGROUND', (1, 0), (1, 0), c_emerald_light),
        ('BOX', (1, 0), (1, 0), 1, c_emerald),
        ('PADDING', (0, 0), (-1, -1), 9),
        ('VALIGN', (0, 0), (-1, -1), 'TOP'),
    ]))
    story.append(plans_table)
    story.append(Spacer(1, 10))

    # ---------------------------------------------------------
    # PROMO BANNER: GARANTÍA DE SATISFACCIÓN DE 14 DÍAS
    # ---------------------------------------------------------
    promo_title = Paragraph("<font size=11 color='#D97706'><b>GARANTÍA DE SATISFACCIÓN: PRUEBA PILOTO DE 14 DÍAS SIN CARGO</b></font>", ParagraphStyle('PTitle', parent=style_body, alignment=TA_CENTER))
    promo_desc = Paragraph("Pruebe MediSecretaria AI durante 2 semanas en su consultorio sin ningún compromiso de permanencia. Compruebe de primera mano cómo sus turnos se agendan solos y cómo disminuye el ausentismo de sus pacientes.", ParagraphStyle('PDesc', parent=style_body, alignment=TA_CENTER, fontSize=8.5, leading=12))

    promo_table = Table([[promo_title], [Spacer(1, 2)], [promo_desc]], colWidths=[522])
    promo_table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, -1), colors.HexColor('#FEF3C7')),
        ('BOX', (0, 0), (-1, -1), 1, c_gold),
        ('PADDING', (0, 0), (-1, -1), 8),
        ('ALIGN', (0, 0), (-1, -1), 'CENTER'),
    ]))
    story.append(promo_table)
    story.append(Spacer(1, 10))

    # ---------------------------------------------------------
    # CALL TO ACTION & CONTACT FOOTER BOX
    # ---------------------------------------------------------
    cta_header = Paragraph("<b>¿Listo para modernizar su consultorio médico?</b>", ParagraphStyle('CTAH', parent=style_title, fontSize=13, leading=16, textColor=colors.white, alignment=TA_CENTER))
    cta_body = Paragraph(
        "Solicite su demostración interactiva en vivo de 10 minutos o active su prueba piloto de 14 días hoy mismo.<br/>"
        "<b>WhatsApp Directo Comercial:</b> +54 9 11 6812-4490 &nbsp;|&nbsp; <b>Email:</b> contacto@medisecretaria.ai<br/>"
        "<b>Sitio Web:</b> www.medisecretaria.ai &nbsp;|&nbsp; <b>Entre Ríos & Argentina</b>",
        ParagraphStyle('CTAB', parent=style_subtitle, fontSize=9, leading=13, textColor=colors.HexColor('#CBD5E1'), alignment=TA_CENTER)
    )

    cta_table = Table([[cta_header], [Spacer(1, 4)], [cta_body]], colWidths=[522])
    cta_table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, -1), c_dark),
        ('BOX', (0, 0), (-1, -1), 1.5, c_teal),
        ('PADDING', (0, 0), (-1, -1), 10),
        ('ALIGN', (0, 0), (-1, -1), 'CENTER'),
    ]))
    story.append(cta_table)

    # Build PDF Document
    doc.build(story, canvasmaker=NumberedCanvas)
    print(f"[OK] PDF Comercial infalible generado exitosamente en: {os.path.abspath(filename)}")

    # Render PDF pages as PNG images for previews
    try:
        pdf_doc = fitz.open(filename)
        img_paths = []
        for page_num in range(len(pdf_doc)):
            page = pdf_doc[page_num]
            pix = page.get_pixmap(dpi=150)
            img_filename = f"MediSecretaria_Propuesta_Pagina_{page_num + 1}.png"
            pix.save(img_filename)
            img_paths.append(os.path.abspath(img_filename))
            print(f"[IMAGE] Pagina {page_num + 1} exportada como imagen: {img_filename}")
        return filename, img_paths
    except Exception as e:
        print(f"[WARN] No se pudo generar la vista previa en imagen: {e}")
        return filename, []


if __name__ == '__main__':
    create_commercial_pdf()
