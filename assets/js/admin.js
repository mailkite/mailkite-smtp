( function () {
	'use strict';

	// Settings tab: show only the section for the selected mailer.
	var radios = document.querySelectorAll( 'input[name="mailer"]' );
	if ( radios.length ) {
		var sync = function () {
			var picked = document.querySelector( 'input[name="mailer"]:checked' );
			var mailer = picked ? picked.value : 'php';
			document.querySelectorAll( '[data-mk-section]' ).forEach( function ( el ) {
				el.style.display = el.getAttribute( 'data-mk-section' ) === mailer ? '' : 'none';
			} );
		};
		radios.forEach( function ( r ) {
			r.addEventListener( 'change', sync );
		} );
		sync();
	}

	// Settings tab: routing-rules repeater.
	var addButton = document.getElementById( 'mk-rule-add' );
	var rulesTable = document.getElementById( 'mk-rules' );
	if ( addButton && rulesTable ) {
		addButton.addEventListener( 'click', function () {
			var tbody = rulesTable.querySelector( 'tbody' );
			var row = tbody.rows[ tbody.rows.length - 1 ].cloneNode( true );
			var index = tbody.rows.length;
			row.querySelectorAll( 'select,input' ).forEach( function ( el ) {
				el.name = el.name.replace( /\[\d+\]/, '[' + index + ']' );
				if ( 'text' === el.type ) {
					el.value = '';
				}
			} );
			tbody.appendChild( row );
		} );
		rulesTable.addEventListener( 'click', function ( e ) {
			if ( e.target.classList.contains( 'mk-rule-del' ) ) {
				var tbody = rulesTable.querySelector( 'tbody' );
				if ( tbody.rows.length > 1 ) {
					e.target.closest( 'tr' ).remove();
				} else {
					e.target.closest( 'tr' ).querySelector( 'input[type=text]' ).value = '';
				}
			}
		} );
	}
} )();
